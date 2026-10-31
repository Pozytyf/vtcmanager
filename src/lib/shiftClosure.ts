/**
 * Shift closure performed from the browser.
 *
 * This is NOT an atomic transaction: each step is a separate request. To
 * avoid inconsistent states the steps are ordered and compensated:
 *   1. the shift is claimed with a conditional update (status = 'active'),
 *      so a double click or a second tab cannot close it twice;
 *   2. the income is inserted; on failure the shift is reopened;
 *   3. the fuel expense is inserted (when > 0); on failure the income is
 *      deleted and the shift reopened;
 *   4. the vehicle mileage is updated; a failure here is reported as a
 *      warning because no financial data depends on it.
 * If a compensation itself fails, the result says so explicitly.
 */

export interface ClosureError { message: string; code?: string }
export interface ClosureResult<T = unknown> { data: T | null; error: ClosureError | null }

type Awaitable<T> = PromiseLike<T>;
interface Filter<T> {
  eq(column: string, value: unknown): Filter<T>;
  select(columns: string): Awaitable<ClosureResult<T>>;
}
export interface ClosureClient {
  from(table: string): {
    update(values: Record<string, unknown>): Filter<unknown[]>;
    insert(values: Record<string, unknown>): { select(columns: string): Awaitable<ClosureResult<unknown[]>> };
    delete(): Filter<unknown[]>;
  };
}

export interface ActiveShiftSnapshot {
  id: string;
  vehicle_id: string;
  start_mileage: number;
  total_revenue: number;
  fuel_cost: number;
  notes: string | null;
}

export interface CloseShiftInput {
  shift: ActiveShiftSnapshot;
  userId: string;
  endMileage: number;
  revenue: number;
  fuel: number;
  notes: string | null;
  now: Date;
  /** yyyy-MM-dd of `now`, local time */
  day: string;
  /** dd/MM/yyyy of `now`, local time */
  dayLabel: string;
}

export type CloseShiftValidation = "invalid_mileage" | "invalid_revenue" | "invalid_fuel" | null;

export function validateClosure(input: Pick<CloseShiftInput, "shift" | "endMileage" | "revenue" | "fuel">): CloseShiftValidation {
  if (!Number.isInteger(input.endMileage) || input.endMileage < input.shift.start_mileage) return "invalid_mileage";
  if (!Number.isFinite(input.revenue) || input.revenue < 0) return "invalid_revenue";
  if (!Number.isFinite(input.fuel) || input.fuel < 0) return "invalid_fuel";
  return null;
}

export type CloseShiftOutcome<S> =
  | { status: "closed"; shift: S; incomeId: string; expenseId: string | null; warnings: Array<"vehicle_mileage_not_updated"> }
  | { status: "already_closed" }
  | { status: "failed"; step: "validation"; reason: Exclude<CloseShiftValidation, null> }
  | {
      status: "failed";
      step: "shift" | "income" | "expense";
      message: string;
      /** true when every compensation succeeded: nothing was saved, the user can retry */
      rolledBack: boolean;
      rollbackErrors: string[];
    };

const SHIFT_SELECT = "*, vehicles(model, plate_number)";

function firstRow<T>(data: unknown): T | null {
  return Array.isArray(data) && data.length > 0 ? (data[0] as T) : null;
}

export async function closeShift<S extends { id: string; vehicles?: { model?: string } | null }>(
  client: ClosureClient,
  input: CloseShiftInput,
): Promise<CloseShiftOutcome<S>> {
  const invalid = validateClosure(input);
  if (invalid) return { status: "failed", step: "validation", reason: invalid };

  const { shift, userId } = input;

  // 1. Claim the shift (only if still active).
  const claim = await client
    .from("shifts")
    .update({
      end_time: input.now.toISOString(),
      end_mileage: input.endMileage,
      total_revenue: input.revenue,
      fuel_cost: input.fuel,
      notes: input.notes,
      status: "completed",
    })
    .eq("id", shift.id)
    .eq("status", "active")
    .select(SHIFT_SELECT);
  if (claim.error) {
    return { status: "failed", step: "shift", message: claim.error.message, rolledBack: true, rollbackErrors: [] };
  }
  const closed = firstRow<S>(claim.data);
  if (!closed) return { status: "already_closed" };

  const rollbackErrors: string[] = [];
  const reopenShift = async () => {
    try {
      const r = await client
        .from("shifts")
        .update({
          end_time: null,
          end_mileage: null,
          total_revenue: shift.total_revenue,
          fuel_cost: shift.fuel_cost,
          notes: shift.notes,
          status: "active",
        })
        .eq("id", shift.id)
        .select("id");
      if (r.error || !firstRow(r.data)) rollbackErrors.push(`shift: ${r.error?.message ?? "not reopened"}`);
    } catch (e) {
      rollbackErrors.push(`shift: ${e instanceof Error ? e.message : String(e)}`);
    }
  };

  // 2. Income.
  let incomeId: string;
  try {
    const income = await client
      .from("incomes")
      .insert({
        user_id: userId,
        amount: input.revenue,
        date: input.day,
        payment_method: "Mixte",
        vehicle_id: shift.vehicle_id,
        notes: `Shift - ${closed.vehicles?.model || "Véhicule"}`,
      })
      .select("id");
    const row = firstRow<{ id: string }>(income.data);
    if (income.error || !row) throw new Error(income.error?.message ?? "Income not saved");
    incomeId = row.id;
  } catch (e) {
    await reopenShift();
    return { status: "failed", step: "income", message: e instanceof Error ? e.message : String(e), rolledBack: rollbackErrors.length === 0, rollbackErrors };
  }

  // 3. Fuel expense.
  let expenseId: string | null = null;
  if (input.fuel > 0) {
    try {
      const expense = await client
        .from("expenses")
        .insert({
          user_id: userId,
          amount: input.fuel,
          date: input.day,
          category: "fuel",
          vehicle_id: shift.vehicle_id,
          description: `Carburant - Shift ${input.dayLabel}`,
        })
        .select("id");
      const row = firstRow<{ id: string }>(expense.data);
      if (expense.error || !row) throw new Error(expense.error?.message ?? "Expense not saved");
      expenseId = row.id;
    } catch (e) {
      try {
        const del = await client.from("incomes").delete().eq("id", incomeId).select("id");
        if (del.error || !firstRow(del.data)) rollbackErrors.push(`income: ${del.error?.message ?? "not deleted"}`);
      } catch (err) {
        rollbackErrors.push(`income: ${err instanceof Error ? err.message : String(err)}`);
      }
      await reopenShift();
      return { status: "failed", step: "expense", message: e instanceof Error ? e.message : String(e), rolledBack: rollbackErrors.length === 0, rollbackErrors };
    }
  }

  // 4. Vehicle mileage (non-financial).
  const warnings: Array<"vehicle_mileage_not_updated"> = [];
  try {
    const v = await client.from("vehicles").update({ mileage: input.endMileage }).eq("id", shift.vehicle_id).select("id");
    if (v.error || !firstRow(v.data)) warnings.push("vehicle_mileage_not_updated");
  } catch {
    warnings.push("vehicle_mileage_not_updated");
  }

  return { status: "closed", shift: closed, incomeId, expenseId, warnings };
}
