import { useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Play, Square, Car, Clock, Fuel, TrendingUp, MapPin, Pencil, Trash2 } from "lucide-react";
import { format, formatDistanceToNow } from "date-fns";
import { fr, enUS } from "date-fns/locale";
import ConfirmDialog from "@/components/ConfirmDialog";
import { useTranslation } from "react-i18next";
import { PageSEO } from "@/components/PageSEO";
import { closeShift, type ClosureClient } from "@/lib/shiftClosure";

interface Shift {
  id: string;
  vehicle_id: string;
  start_time: string;
  end_time: string | null;
  start_mileage: number;
  end_mileage: number | null;
  total_revenue: number;
  fuel_cost: number;
  notes: string | null;
  status: string;
  vehicles?: { model: string; plate_number: string };
}

interface Vehicle {
  id: string;
  model: string;
  plate_number: string;
  mileage: number;
}

const Shifts = () => {
  const { user } = useAuth();
  const { toast } = useToast();
  const { t, i18n } = useTranslation();
  const dateFnsLocale = i18n.language === 'fr' ? fr : enUS;
  const [shifts, setShifts] = useState<Shift[]>([]);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [activeShift, setActiveShift] = useState<Shift | null>(null);
  const [loading, setLoading] = useState(true);
  const [startDialogOpen, setStartDialogOpen] = useState(false);
  const [endDialogOpen, setEndDialogOpen] = useState(false);
  const [editDialogOpen, setEditDialogOpen] = useState(false);
  const [editingShift, setEditingShift] = useState<Shift | null>(null);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [closing, setClosing] = useState(false);
  const closingRef = useRef(false);

  const [selectedVehicle, setSelectedVehicle] = useState("");
  const [startMileage, setStartMileage] = useState("");
  const [endMileage, setEndMileage] = useState("");
  const [totalRevenue, setTotalRevenue] = useState("");
  const [fuelCost, setFuelCost] = useState("");
  const [notes, setNotes] = useState("");

  useEffect(() => { if (user) fetchData(); }, [user]);

  const fetchData = async () => {
    const [{ data: shiftsData }, { data: vehiclesData }] = await Promise.all([
      supabase.from("shifts").select("*, vehicles(model, plate_number)").order("created_at", { ascending: false }).limit(50),
      supabase.from("vehicles").select("id, model, plate_number, mileage"),
    ]);
    setShifts(shiftsData || []);
    setVehicles(vehiclesData || []);
    const active = (shiftsData || []).find(s => s.status === "active");
    setActiveShift(active || null);
    setLoading(false);
  };

  const handleStartShift = async () => {
    if (!selectedVehicle || !startMileage) { toast({ title: t('common.error'), description: t('shifts.selectVehicle'), variant: "destructive" }); return; }
    const mileage = parseInt(startMileage);
    if (isNaN(mileage) || mileage < 0) { toast({ title: t('common.error'), description: "Kilométrage invalide", variant: "destructive" }); return; }
    const { data, error } = await supabase.from("shifts").insert({ user_id: user?.id, vehicle_id: selectedVehicle, start_mileage: mileage, status: "active" }).select("*, vehicles(model, plate_number)").single();
    if (error) { toast({ title: t('common.error'), description: "Impossible de démarrer", variant: "destructive" }); return; }
    const { error: vehicleError } = await supabase.from("vehicles").update({ mileage }).eq("id", selectedVehicle);
    if (vehicleError) toast({ title: t('shifts.closeWarningTitle'), description: t('shifts.vehicleMileageNotUpdated'), variant: "destructive" });
    setActiveShift(data);
    setShifts(prev => [data, ...prev]);
    setStartDialogOpen(false);
    resetForm();
    toast({ title: t('shifts.shiftStarted'), description: t('shifts.goodWork') });
  };

  const handleEndShift = async () => {
    if (closingRef.current) return; // double-click guard (state updates are async)
    if (!activeShift || !endMileage || !totalRevenue || !user) { toast({ title: t('common.error'), description: "Données requises", variant: "destructive" }); return; }
    const now = new Date();
    closingRef.current = true;
    setClosing(true);
    try {
      const outcome = await closeShift<Shift>(supabase as unknown as ClosureClient, {
        shift: activeShift,
        userId: user.id,
        endMileage: Number(endMileage),
        revenue: Number(totalRevenue),
        fuel: fuelCost.trim() === "" ? 0 : Number(fuelCost),
        notes: notes || null,
        now,
        day: format(now, "yyyy-MM-dd"),
        dayLabel: format(now, "dd/MM/yyyy"),
      });

      if (outcome.status === "closed") {
        setActiveShift(null);
        setShifts(prev => prev.map(s => s.id === outcome.shift.id ? outcome.shift : s));
        setEndDialogOpen(false);
        resetForm();
        toast({ title: t('shifts.shiftEnded'), description: `${t('shifts.totalRevenue')}: ${Number(totalRevenue).toLocaleString()} CFA` });
        if (outcome.warnings.includes("vehicle_mileage_not_updated")) {
          toast({ title: t('shifts.closeWarningTitle'), description: t('shifts.vehicleMileageNotUpdated'), variant: "destructive" });
        }
        return;
      }
      if (outcome.status === "already_closed") {
        setEndDialogOpen(false);
        toast({ title: t('shifts.alreadyClosed') });
        await fetchData();
        return;
      }
      if (outcome.step === "validation") {
        const key = outcome.reason === "invalid_mileage" ? "shifts.invalidMileage" : outcome.reason === "invalid_revenue" ? "shifts.invalidRevenue" : "shifts.invalidFuel";
        toast({ title: t('common.error'), description: t(key), variant: "destructive" });
        return;
      }
      console.error("Shift closure failed", outcome);
      const stepKey = outcome.step === "income" ? "shifts.closeFailedIncome" : outcome.step === "expense" ? "shifts.closeFailedExpense" : "shifts.closeFailedShift";
      toast({
        title: t('shifts.closeFailedTitle'),
        description: `${t(stepKey)} ${outcome.rolledBack ? t('shifts.closeRolledBack') : t('shifts.closeRollbackFailed')}`,
        variant: "destructive",
      });
      await fetchData();
    } finally {
      closingRef.current = false;
      setClosing(false);
    }
  };

  const resetForm = () => { setSelectedVehicle(""); setStartMileage(""); setEndMileage(""); setTotalRevenue(""); setFuelCost(""); setNotes(""); };

  const handleEdit = (shift: Shift) => {
    setEditingShift(shift);
    setSelectedVehicle(shift.vehicle_id);
    setStartMileage(shift.start_mileage.toString());
    setEndMileage(shift.end_mileage?.toString() || "");
    setTotalRevenue(shift.total_revenue.toString());
    setFuelCost(shift.fuel_cost.toString());
    setNotes(shift.notes || "");
    setEditDialogOpen(true);
  };

  const handleUpdateShift = async () => {
    if (!editingShift) return;
    const { data, error } = await supabase.from("shifts").update({
      start_mileage: parseInt(startMileage), end_mileage: endMileage ? parseInt(endMileage) : null,
      total_revenue: parseFloat(totalRevenue) || 0, fuel_cost: parseFloat(fuelCost) || 0, notes: notes || null,
    }).eq("id", editingShift.id).select("*, vehicles(model, plate_number)").single();
    if (error) { toast({ title: t('common.error'), variant: "destructive" }); return; }
    setShifts(prev => prev.map(s => s.id === data.id ? data : s));
    setEditDialogOpen(false);
    setEditingShift(null);
    resetForm();
    toast({ title: t('common.success') });
  };

  const handleDelete = async () => {
    if (!deleteId) return;
    const { error } = await supabase.from("shifts").delete().eq("id", deleteId);
    if (!error) setShifts(prev => prev.filter(s => s.id !== deleteId));
    setDeleteId(null);
  };

  const todayStr = format(new Date(), "yyyy-MM-dd");
  const todayShifts = shifts.filter(s => s.status === "completed" && s.end_time && format(new Date(s.end_time), "yyyy-MM-dd") === todayStr);
  const todayRevenue = todayShifts.reduce((sum, s) => sum + Number(s.total_revenue), 0);
  const todayKm = todayShifts.reduce((sum, s) => sum + ((s.end_mileage || 0) - s.start_mileage), 0);

  if (loading) {
    return (<div className="flex min-h-[400px] items-center justify-center"><div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent"></div></div>);
  }

  return (
    <div className="space-y-6">
      <PageSEO
        title={t('shifts.title')}
        description="Gérez vos shifts VTC : démarrage, clôture, revenus et kilométrage par course en temps réel."
        path="/shifts"
      />
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-foreground">{t('shifts.title')}</h1>
        <p className="text-muted-foreground text-sm sm:text-base">{t('shifts.subtitle')}</p>
      </div>

      {activeShift ? (
        <Card className="border-2 border-accent bg-accent/5">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2"><div className="h-3 w-3 rounded-full bg-accent animate-pulse" /><CardTitle className="text-base sm:text-lg">{t('shifts.activeShift')}</CardTitle></div>
              <Badge variant="default" className="bg-accent text-xs">
                <Clock className="mr-1 h-3 w-3" />
                {formatDistanceToNow(new Date(activeShift.start_time), { locale: dateFnsLocale, addSuffix: false })}
              </Badge>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center gap-4">
              <div className="flex h-10 w-10 sm:h-12 sm:w-12 items-center justify-center rounded-lg bg-primary/10"><Car className="h-5 w-5 sm:h-6 sm:w-6 text-primary" /></div>
              <div><p className="font-semibold text-sm sm:text-base">{activeShift.vehicles?.model}</p><p className="text-xs sm:text-sm text-muted-foreground">{activeShift.vehicles?.plate_number}</p></div>
            </div>
            <div className="flex items-center gap-2 text-sm text-muted-foreground"><MapPin className="h-4 w-4" /><span>{t('shifts.departure')}: {activeShift.start_mileage.toLocaleString()} km</span></div>
            <Button onClick={() => setEndDialogOpen(true)} className="w-full bg-destructive hover:bg-destructive/90"><Square className="mr-2 h-4 w-4" />{t('shifts.endShift')}</Button>
          </CardContent>
        </Card>
      ) : (
        <Card className="border-dashed">
          <CardContent className="flex flex-col items-center justify-center py-8 sm:py-10">
            <Car className="h-10 w-10 sm:h-12 sm:w-12 text-muted-foreground mb-4" />
            <p className="text-muted-foreground mb-4 text-sm sm:text-base">{t('shifts.noActiveShift')}</p>
            <Button onClick={() => { resetForm(); setStartDialogOpen(true); }} size="lg"><Play className="mr-2 h-5 w-5" />{t('shifts.startShift')}</Button>
          </CardContent>
        </Card>
      )}

      <div className="grid gap-3 sm:gap-4 grid-cols-2">
        <Card>
          <CardHeader className="pb-2 p-3 sm:p-6 sm:pb-2"><CardTitle className="text-xs sm:text-sm font-medium text-muted-foreground">{t('shifts.todayRevenue')}</CardTitle></CardHeader>
          <CardContent className="p-3 pt-0 sm:p-6 sm:pt-0"><div className="flex items-center gap-2"><TrendingUp className="h-4 w-4 sm:h-5 sm:w-5 text-accent" /><span className="text-lg sm:text-2xl font-bold">{todayRevenue.toLocaleString()} CFA</span></div></CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2 p-3 sm:p-6 sm:pb-2"><CardTitle className="text-xs sm:text-sm font-medium text-muted-foreground">{t('shifts.todayKm')}</CardTitle></CardHeader>
          <CardContent className="p-3 pt-0 sm:p-6 sm:pt-0"><div className="flex items-center gap-2"><MapPin className="h-4 w-4 sm:h-5 sm:w-5 text-primary" /><span className="text-lg sm:text-2xl font-bold">{todayKm.toLocaleString()} km</span></div></CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader><CardTitle className="text-base sm:text-lg">{t('shifts.history')}</CardTitle><CardDescription className="text-xs sm:text-sm">{t('shifts.last10')}</CardDescription></CardHeader>
        <CardContent>
          <div className="space-y-3 sm:space-y-4">
            {shifts.filter(s => s.status === "completed").slice(0, 10).map((shift) => (
              <div key={shift.id} className="flex flex-col sm:flex-row sm:items-center justify-between border-b border-border pb-3 sm:pb-4 last:border-0 last:pb-0 gap-2">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-medium text-sm">{shift.vehicles?.model}</span>
                    <Badge variant="outline" className="text-xs">{shift.vehicles?.plate_number}</Badge>
                  </div>
                  <div className="flex items-center gap-3 sm:gap-4 text-xs sm:text-sm text-muted-foreground flex-wrap">
                    <span>{shift.end_time && format(new Date(shift.end_time), "dd MMM yyyy", { locale: dateFnsLocale })}</span>
                    <span>{((shift.end_mileage || 0) - shift.start_mileage).toLocaleString()} km</span>
                    {shift.fuel_cost > 0 && (<span className="flex items-center gap-1"><Fuel className="h-3 w-3" />{Number(shift.fuel_cost).toLocaleString()} CFA</span>)}
                  </div>
                </div>
                <div className="flex items-center gap-2 justify-between sm:justify-end">
                  <p className="font-semibold text-accent text-sm sm:text-base">+{Number(shift.total_revenue).toLocaleString()} CFA</p>
                  <div className="flex gap-1">
                    <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => handleEdit(shift)}><Pencil className="h-3 w-3 sm:h-4 sm:w-4" /></Button>
                    <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => setDeleteId(shift.id)}><Trash2 className="h-3 w-3 sm:h-4 sm:w-4 text-destructive" /></Button>
                  </div>
                </div>
              </div>
            ))}
            {shifts.filter(s => s.status === "completed").length === 0 && (<p className="text-center text-muted-foreground py-8 text-sm">{t('shifts.noCompleted')}</p>)}
          </div>
        </CardContent>
      </Card>

      {/* Start Shift Dialog */}
      <Dialog open={startDialogOpen} onOpenChange={setStartDialogOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>{t('shifts.startShift')}</DialogTitle></DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label>{t('common.vehicle')}</Label>
              <Select value={selectedVehicle} onValueChange={setSelectedVehicle}><SelectTrigger><SelectValue placeholder={t('shifts.selectVehicle')} /></SelectTrigger><SelectContent>{vehicles.map(v => (<SelectItem key={v.id} value={v.id}>{v.model} - {v.plate_number}</SelectItem>))}</SelectContent></Select>
            </div>
            <div className="space-y-2">
              <Label>{t('shifts.startMileage')}</Label>
              <Input type="number" placeholder="Ex: 125000" value={startMileage} onChange={(e) => setStartMileage(e.target.value)} />
              {selectedVehicle && (<p className="text-xs text-muted-foreground">{t('shifts.lastMileage')}: {vehicles.find(v => v.id === selectedVehicle)?.mileage.toLocaleString()} km</p>)}
            </div>
            <Button onClick={handleStartShift} className="w-full"><Play className="mr-2 h-4 w-4" />{t('shifts.start')}</Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* End Shift Dialog */}
      <Dialog open={endDialogOpen} onOpenChange={setEndDialogOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>{t('shifts.endShift')}</DialogTitle></DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2"><Label>{t('shifts.endMileage')} *</Label><Input type="number" value={endMileage} onChange={(e) => setEndMileage(e.target.value)} /><p className="text-xs text-muted-foreground">{t('shifts.departure')}: {activeShift?.start_mileage.toLocaleString()} km</p></div>
            <div className="space-y-2"><Label>{t('shifts.totalRevenue')} *</Label><Input type="number" value={totalRevenue} onChange={(e) => setTotalRevenue(e.target.value)} /></div>
            <div className="space-y-2"><Label>{t('shifts.fuelCost')}</Label><Input type="number" value={fuelCost} onChange={(e) => setFuelCost(e.target.value)} /></div>
            <div className="space-y-2"><Label>{t('common.notes')}</Label><Textarea value={notes} onChange={(e) => setNotes(e.target.value)} /></div>
            <Button onClick={handleEndShift} disabled={closing} className="w-full"><Square className="mr-2 h-4 w-4" />{closing ? t('shifts.closing') : t('shifts.endAndSave')}</Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Edit Shift Dialog */}
      <Dialog open={editDialogOpen} onOpenChange={setEditDialogOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>{t('shifts.editShift')}</DialogTitle></DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2"><Label>{t('shifts.startMileage')}</Label><Input type="number" value={startMileage} onChange={(e) => setStartMileage(e.target.value)} /></div>
            <div className="space-y-2"><Label>{t('shifts.endMileage')}</Label><Input type="number" value={endMileage} onChange={(e) => setEndMileage(e.target.value)} /></div>
            <div className="space-y-2"><Label>{t('shifts.totalRevenue')}</Label><Input type="number" value={totalRevenue} onChange={(e) => setTotalRevenue(e.target.value)} /></div>
            <div className="space-y-2"><Label>{t('shifts.fuelCost')}</Label><Input type="number" value={fuelCost} onChange={(e) => setFuelCost(e.target.value)} /></div>
            <div className="space-y-2"><Label>{t('common.notes')}</Label><Textarea value={notes} onChange={(e) => setNotes(e.target.value)} /></div>
            <div className="flex gap-2">
              <Button onClick={handleUpdateShift} className="flex-1">{t('common.edit')}</Button>
              <Button type="button" variant="outline" onClick={() => { setEditDialogOpen(false); setEditingShift(null); }} className="flex-1">{t('common.cancel')}</Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <ConfirmDialog open={!!deleteId} onOpenChange={(open) => !open && setDeleteId(null)} title={t('common.delete')} description={t('shifts.deleteConfirm')} onConfirm={handleDelete} confirmText={t('common.delete')} />
    </div>
  );
};

export default Shifts;