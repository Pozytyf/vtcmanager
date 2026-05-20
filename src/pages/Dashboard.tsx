import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { TrendingUp, DollarSign, AlertTriangle, Filter } from "lucide-react";
import { LineChart, Line, BarChart, Bar, PieChart, Pie, Cell, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend } from "recharts";
import { format, startOfMonth, startOfWeek, subDays, subMonths } from "date-fns";
import { fr, enUS } from "date-fns/locale";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useTranslation } from "react-i18next";
import { PageSEO } from "@/components/PageSEO";

interface ExpenseDetail {
  category: string;
  amount: number;
}

interface DetailData {
  title: string;
  period: string;
  revenue: number;
  expenses: ExpenseDetail[];
  totalExpenses: number;
  profit: number;
  expensePercentage: number;
}

const Dashboard = () => {
  const { user } = useAuth();
  const { t, i18n } = useTranslation();
  const dateFnsLocale = i18n.language === 'fr' ? fr : enUS;
  const [stats, setStats] = useState({
    todayIncome: 0,
    weekIncome: 0,
    monthIncome: 0,
    monthExpenses: 0,
    netProfit: 0,
  });
  const [alerts, setAlerts] = useState<any[]>([]);
  const [chartData, setChartData] = useState<any[]>([]);
  const [dailyReport, setDailyReport] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [filterPeriod, setFilterPeriod] = useState("7");
  const [detailDialogOpen, setDetailDialogOpen] = useState(false);
  const [detailData, setDetailData] = useState<DetailData | null>(null);
  const [allIncomes, setAllIncomes] = useState<any[]>([]);
  const [allExpenses, setAllExpenses] = useState<any[]>([]);
  const [monthlyRevenueData, setMonthlyRevenueData] = useState<any[]>([]);
  const [expenseByCategoryData, setExpenseByCategoryData] = useState<any[]>([]);

  useEffect(() => {
    if (user) {
      fetchDashboardData();
    }
  }, [user, filterPeriod]);

  const getStartDateForPeriod = (period: string): Date => {
    const today = new Date();
    switch (period) {
      case "7": return subDays(today, 7);
      case "14": return subDays(today, 14);
      case "30": return subDays(today, 30);
      case "90": return subMonths(today, 3);
      case "180": return subMonths(today, 6);
      case "365": return subMonths(today, 12);
      default: return subDays(today, 7);
    }
  };

  const fetchDashboardData = async () => {
    const today = new Date();
    const weekStart = startOfWeek(today, { locale: dateFnsLocale });
    const monthStart = startOfMonth(today);
    const periodStart = getStartDateForPeriod(filterPeriod);
    const earliestDate = periodStart < monthStart ? periodStart : monthStart;
    
    const { data: incomes } = await supabase
      .from("incomes")
      .select("*")
      .eq("user_id", user?.id)
      .gte("date", format(earliestDate, "yyyy-MM-dd"))
      .order("date", { ascending: false });

    const { data: expenses } = await supabase
      .from("expenses")
      .select("*")
      .eq("user_id", user?.id)
      .gte("date", format(earliestDate, "yyyy-MM-dd"))
      .order("date", { ascending: false });

    const { data: vehicles } = await supabase
      .from("vehicles")
      .select("*")
      .eq("user_id", user?.id);

    setAllIncomes(incomes || []);
    setAllExpenses(expenses || []);

    const todayStr = format(today, "yyyy-MM-dd");
    const todayIncome = incomes?.filter(i => i.date === todayStr).reduce((sum, i) => sum + Number(i.amount), 0) || 0;
    const weekIncome = incomes?.filter(i => new Date(i.date) >= weekStart).reduce((sum, i) => sum + Number(i.amount), 0) || 0;
    const monthIncome = incomes?.filter(i => new Date(i.date) >= monthStart).reduce((sum, i) => sum + Number(i.amount), 0) || 0;
    const monthExpenses = expenses?.filter(e => new Date(e.date) >= monthStart).reduce((sum, e) => sum + Number(e.amount), 0) || 0;

    setStats({ todayIncome, weekIncome, monthIncome, monthExpenses, netProfit: monthIncome - monthExpenses });

    const periodIncomes = incomes?.filter(i => new Date(i.date) >= periodStart) || [];
    const periodExpenses = expenses?.filter(e => new Date(e.date) >= periodStart) || [];
    generateChartData(today, periodIncomes, periodExpenses, parseInt(filterPeriod));
    generateMonthlyRevenueData(incomes || [], expenses || []);
    generateExpenseByCategoryData(periodExpenses);

    const dailyMap = new Map();
    periodIncomes.forEach((inc) => {
      if (!dailyMap.has(inc.date)) dailyMap.set(inc.date, { date: inc.date, recettes: 0, dépenses: 0 });
      dailyMap.get(inc.date).recettes += Number(inc.amount);
    });
    periodExpenses.forEach((exp) => {
      if (!dailyMap.has(exp.date)) dailyMap.set(exp.date, { date: exp.date, recettes: 0, dépenses: 0 });
      dailyMap.get(exp.date).dépenses += Number(exp.amount);
    });
    
    const dailyReportData = Array.from(dailyMap.values())
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
      .map(day => ({ ...day, net: day.recettes - day.dépenses }));
    setDailyReport(dailyReportData);

    const alertsList: any[] = [];
    if (vehicles && vehicles.length > 0) {
      vehicles.forEach((vehicle) => {
        const todayDate = new Date();
        if (vehicle.next_oil_change && vehicle.mileage >= vehicle.next_oil_change - 1000) {
          alertsList.push({
            type: "warning",
            message: `${t('vehicles.oilChange')} - ${vehicle.model} (${vehicle.plate_number}) : ${vehicle.next_oil_change - vehicle.mileage} ${t('vehicles.kmRemaining')}`,
          });
        }
        if (vehicle.insurance_expiry) {
          const insuranceDate = new Date(vehicle.insurance_expiry);
          const daysUntilExpiry = Math.ceil((insuranceDate.getTime() - todayDate.getTime()) / (1000 * 60 * 60 * 24));
          if (daysUntilExpiry <= 30) {
            alertsList.push({
              type: daysUntilExpiry <= 7 ? "error" : "warning",
              message: `${t('vehicles.insurance')} - ${daysUntilExpiry} ${t('alerts.daysRemaining')} - ${vehicle.model}`,
            });
          }
        }
        if (vehicle.technical_inspection_expiry) {
          const inspectionDate = new Date(vehicle.technical_inspection_expiry);
          const daysUntilExpiry = Math.ceil((inspectionDate.getTime() - todayDate.getTime()) / (1000 * 60 * 60 * 24));
          if (daysUntilExpiry <= 30) {
            alertsList.push({
              type: daysUntilExpiry <= 7 ? "error" : "warning",
              message: `${t('vehicles.inspection')} - ${daysUntilExpiry} ${t('alerts.daysRemaining')} - ${vehicle.model}`,
            });
          }
        }
      });
    }
    setAlerts(alertsList);
    setLoading(false);
  };

  const generateChartData = (today: Date, incomes: any[], expenses: any[], days: number) => {
    const data = [];
    if (days > 60) {
      const weeksCount = Math.ceil(days / 7);
      for (let i = weeksCount - 1; i >= 0; i--) {
        const weekEnd = subDays(today, i * 7);
        const weekStart = subDays(weekEnd, 6);
        const weekIncomes = incomes.filter(inc => { const d = new Date(inc.date); return d >= weekStart && d <= weekEnd; }).reduce((sum, inc) => sum + Number(inc.amount), 0);
        const weekExpenses = expenses.filter(exp => { const d = new Date(exp.date); return d >= weekStart && d <= weekEnd; }).reduce((sum, exp) => sum + Number(exp.amount), 0);
        data.push({ date: format(weekStart, "dd MMM", { locale: dateFnsLocale }), recettes: weekIncomes, dépenses: weekExpenses });
      }
    } else {
      for (let i = days - 1; i >= 0; i--) {
        const date = subDays(today, i);
        const dateStr = format(date, "yyyy-MM-dd");
        const dayIncomes = incomes.filter(inc => inc.date === dateStr).reduce((sum, i) => sum + Number(i.amount), 0);
        const dayExpenses = expenses.filter(exp => exp.date === dateStr).reduce((sum, e) => sum + Number(e.amount), 0);
        data.push({ date: format(date, "dd MMM", { locale: dateFnsLocale }), recettes: dayIncomes, dépenses: dayExpenses });
      }
    }
    setChartData(data);
  };

  const generateMonthlyRevenueData = (incomes: any[], expenses: any[]) => {
    const data = [];
    const today = new Date();
    for (let i = 11; i >= 0; i--) {
      const monthDate = subMonths(today, i);
      const mStart = startOfMonth(monthDate);
      const nextMonth = subMonths(today, i - 1);
      const mEnd = i === 0 ? today : startOfMonth(nextMonth);
      const mInc = incomes.filter(inc => { const d = new Date(inc.date); return d >= mStart && d < mEnd; }).reduce((sum, inc) => sum + Number(inc.amount), 0);
      const mExp = expenses.filter(exp => { const d = new Date(exp.date); return d >= mStart && d < mEnd; }).reduce((sum, exp) => sum + Number(exp.amount), 0);
      data.push({ month: format(mStart, "MMM yy", { locale: dateFnsLocale }), revenus: mInc, dépenses: mExp, bénéfice: mInc - mExp });
    }
    setMonthlyRevenueData(data);
  };

  const generateExpenseByCategoryData = (expenses: any[]) => {
    const categoryMap = new Map<string, number>();
    expenses.forEach(exp => { const cat = exp.category || 'Autre'; categoryMap.set(cat, (categoryMap.get(cat) || 0) + Number(exp.amount)); });
    setExpenseByCategoryData(Array.from(categoryMap.entries()).map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value));
  };

  const CATEGORY_COLORS: Record<string, string> = {
    carburant: 'hsl(var(--chart-1))', maintenance: 'hsl(var(--chart-2))', assurance: 'hsl(var(--chart-3))',
    leasing: 'hsl(var(--chart-4))', péage: 'hsl(var(--chart-5))', fuel: 'hsl(var(--chart-1))',
    insurance: 'hsl(var(--chart-3))', tolls: 'hsl(var(--chart-5))',
    nettoyage: 'hsl(200, 70%, 50%)', téléphone: 'hsl(280, 70%, 50%)', autre: 'hsl(0, 0%, 50%)',
  };

  const getCategoryColor = (category: string) => CATEGORY_COLORS[category.toLowerCase()] || 'hsl(var(--muted-foreground))';

  const openDetailDialog = (type: 'today' | 'week' | 'month') => {
    const today = new Date();
    let title = '', period = '', filteredIncomes: any[] = [], filteredExpenses: any[] = [];

    if (type === 'today') {
      const todayStr = format(today, "yyyy-MM-dd");
      title = t('dashboard.detailToday');
      period = format(today, "dd MMMM yyyy", { locale: dateFnsLocale });
      filteredIncomes = allIncomes.filter(i => i.date === todayStr);
      filteredExpenses = allExpenses.filter(e => e.date === todayStr);
    } else if (type === 'week') {
      const weekStart = startOfWeek(today, { locale: dateFnsLocale });
      title = t('dashboard.detailWeek');
      period = `${format(weekStart, "dd MMM", { locale: dateFnsLocale })} - ${format(today, "dd MMM yyyy", { locale: dateFnsLocale })}`;
      filteredIncomes = allIncomes.filter(i => new Date(i.date) >= weekStart);
      filteredExpenses = allExpenses.filter(e => new Date(e.date) >= weekStart);
    } else {
      const mStart = startOfMonth(today);
      title = t('dashboard.detailMonth');
      period = format(today, "MMMM yyyy", { locale: dateFnsLocale });
      filteredIncomes = allIncomes.filter(i => new Date(i.date) >= mStart);
      filteredExpenses = allExpenses.filter(e => new Date(e.date) >= mStart);
    }

    const revenue = filteredIncomes.reduce((sum, i) => sum + Number(i.amount), 0);
    const expensesByCategory = filteredExpenses.reduce((acc: Record<string, ExpenseDetail>, exp) => {
      const cat = exp.category || 'Autre';
      if (!acc[cat]) acc[cat] = { category: cat, amount: 0 };
      acc[cat].amount += Number(exp.amount);
      return acc;
    }, {});
    const expenseDetails: ExpenseDetail[] = Object.values(expensesByCategory);
    const totalExpenses = filteredExpenses.reduce((sum, e) => sum + Number(e.amount), 0);
    const profit = revenue - totalExpenses;
    const expensePercentage = revenue > 0 ? (totalExpenses / revenue) * 100 : 0;

    setDetailData({ title, period, revenue, expenses: expenseDetails, totalExpenses, profit, expensePercentage });
    setDetailDialogOpen(true);
  };

  const getPeriodLabel = (period: string): string => {
    const labels: Record<string, string> = {
      "7": t('dashboard.last7days'), "14": t('dashboard.last14days'), "30": t('dashboard.last30days'),
      "90": t('dashboard.last3months'), "180": t('dashboard.last6months'), "365": t('dashboard.thisYearLabel'),
    };
    return labels[period] || t('dashboard.last7days');
  };

  const periodStart = getStartDateForPeriod(filterPeriod);
  const periodIncomes = allIncomes.filter(i => new Date(i.date) >= periodStart);
  const periodExpenses = allExpenses.filter(e => new Date(e.date) >= periodStart);
  const periodTotalIncome = periodIncomes.reduce((sum, i) => sum + Number(i.amount), 0);
  const periodTotalExpenses = periodExpenses.reduce((sum, e) => sum + Number(e.amount), 0);

  if (loading) {
    return (
      <div className="flex min-h-[400px] items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent"></div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageSEO
        title={t('dashboard.title')}
        description="Vue d'ensemble de votre activité VTC : recettes, dépenses, alertes et statistiques en temps réel."
        path="/"
      />
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-foreground">{t('dashboard.title')}</h1>
        <p className="text-muted-foreground text-sm sm:text-base">{t('dashboard.subtitle')}</p>
      </div>

      {alerts.length > 0 && (
        <div className="space-y-2">
          {alerts.map((alert, index) => (
            <Card key={index} className={`border-l-4 ${alert.type === "error" ? "border-l-destructive bg-destructive/5" : "border-l-warning bg-warning/5"}`}>
              <CardContent className="flex items-center gap-3 p-3 sm:p-4">
                <AlertTriangle className={`h-4 w-4 sm:h-5 sm:w-5 shrink-0 ${alert.type === "error" ? "text-destructive" : "text-warning"}`} />
                <p className="font-medium text-sm sm:text-base">{alert.message}</p>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <div className="grid gap-3 sm:gap-4 grid-cols-2 lg:grid-cols-4">
        <Card className="cursor-pointer transition-all hover:shadow-lg hover:border-accent" onClick={() => openDetailDialog('today')}>
          <CardHeader className="flex flex-row items-center justify-between pb-2 p-3 sm:p-6 sm:pb-2">
            <CardTitle className="text-xs sm:text-sm font-medium text-muted-foreground">{t('dashboard.todayIncome')}</CardTitle>
            <TrendingUp className="h-4 w-4 text-accent hidden sm:block" />
          </CardHeader>
          <CardContent className="p-3 pt-0 sm:p-6 sm:pt-0">
            <div className="text-lg sm:text-2xl font-bold text-foreground">{stats.todayIncome.toFixed(0)}</div>
            <p className="text-xs text-muted-foreground hidden sm:block">{t('dashboard.clickDetails')}</p>
          </CardContent>
        </Card>

        <Card className="cursor-pointer transition-all hover:shadow-lg hover:border-accent" onClick={() => openDetailDialog('week')}>
          <CardHeader className="flex flex-row items-center justify-between pb-2 p-3 sm:p-6 sm:pb-2">
            <CardTitle className="text-xs sm:text-sm font-medium text-muted-foreground">{t('dashboard.weekIncome')}</CardTitle>
            <TrendingUp className="h-4 w-4 text-accent hidden sm:block" />
          </CardHeader>
          <CardContent className="p-3 pt-0 sm:p-6 sm:pt-0">
            <div className="text-lg sm:text-2xl font-bold text-foreground">{stats.weekIncome.toFixed(0)}</div>
            <p className="text-xs text-muted-foreground hidden sm:block">{t('dashboard.clickDetails')}</p>
          </CardContent>
        </Card>

        <Card className="cursor-pointer transition-all hover:shadow-lg hover:border-accent" onClick={() => openDetailDialog('month')}>
          <CardHeader className="flex flex-row items-center justify-between pb-2 p-3 sm:p-6 sm:pb-2">
            <CardTitle className="text-xs sm:text-sm font-medium text-muted-foreground">{t('dashboard.monthIncome')}</CardTitle>
            <TrendingUp className="h-4 w-4 text-accent hidden sm:block" />
          </CardHeader>
          <CardContent className="p-3 pt-0 sm:p-6 sm:pt-0">
            <div className="text-lg sm:text-2xl font-bold text-foreground">{stats.monthIncome.toFixed(0)}</div>
            <p className="text-xs text-muted-foreground hidden sm:block">{t('dashboard.clickDetails')}</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2 p-3 sm:p-6 sm:pb-2">
            <CardTitle className="text-xs sm:text-sm font-medium text-muted-foreground">{t('dashboard.netProfit')}</CardTitle>
            <DollarSign className={`h-4 w-4 hidden sm:block ${stats.netProfit >= 0 ? "text-accent" : "text-destructive"}`} />
          </CardHeader>
          <CardContent className="p-3 pt-0 sm:p-6 sm:pt-0">
            <div className={`text-lg sm:text-2xl font-bold ${stats.netProfit >= 0 ? "text-accent" : "text-destructive"}`}>
              {stats.netProfit.toFixed(0)}
            </div>
            <p className="text-xs text-muted-foreground">{t('dashboard.expenses')}: {stats.monthExpenses.toFixed(0)}</p>
          </CardContent>
        </Card>
      </div>

      {/* Detail Dialog */}
      <Dialog open={detailDialogOpen} onOpenChange={setDetailDialogOpen}>
        <DialogContent className="max-w-md max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{detailData?.title}</DialogTitle>
          </DialogHeader>
          {detailData && (
            <div className="space-y-4">
              <p className="text-sm text-muted-foreground text-center font-medium">{detailData.period}</p>
              <div className="p-4 rounded-lg bg-accent/10 border border-accent/20">
                <p className="text-sm text-muted-foreground">{t('dashboard.turnover')}</p>
                <p className="text-2xl font-bold text-accent">{detailData.revenue.toFixed(0)} CFA</p>
              </div>
              <div className="p-4 rounded-lg bg-destructive/10 border border-destructive/20">
                <p className="text-sm text-muted-foreground mb-3">{t('dashboard.expensesByType')}</p>
                {detailData.expenses.length > 0 ? (
                  <div className="space-y-2">
                    {detailData.expenses.map((exp, idx) => (
                      <div key={idx} className="flex justify-between items-center">
                        <span className="text-sm">{exp.category}</span>
                        <span className="font-medium text-destructive">{exp.amount.toFixed(0)} CFA</span>
                      </div>
                    ))}
                    <div className="border-t border-destructive/20 pt-2 mt-2">
                      <div className="flex justify-between items-center font-bold">
                        <span>{t('dashboard.totalExpenses')}</span>
                        <span className="text-destructive">{detailData.totalExpenses.toFixed(0)} CFA</span>
                      </div>
                    </div>
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground">{t('dashboard.noExpenses')}</p>
                )}
              </div>
              <div className="p-4 rounded-lg bg-muted">
                <p className="text-sm text-muted-foreground">{t('dashboard.ratioLabel')}</p>
                <div className="flex items-center gap-2 mt-1">
                  <div className="flex-1 h-2 bg-background rounded-full overflow-hidden">
                    <div className={`h-full ${detailData.expensePercentage > 80 ? 'bg-destructive' : detailData.expensePercentage > 50 ? 'bg-warning' : 'bg-accent'}`} style={{ width: `${Math.min(detailData.expensePercentage, 100)}%` }} />
                  </div>
                  <span className="font-bold text-sm">{detailData.expensePercentage.toFixed(1)}%</span>
                </div>
              </div>
              <div className={`p-4 rounded-lg ${detailData.profit >= 0 ? 'bg-accent/10 border border-accent/20' : 'bg-destructive/10 border border-destructive/20'}`}>
                <p className="text-sm text-muted-foreground">{t('dashboard.profit')}</p>
                <p className={`text-2xl font-bold ${detailData.profit >= 0 ? 'text-accent' : 'text-destructive'}`}>
                  {detailData.profit >= 0 ? '+' : ''}{detailData.profit.toFixed(0)} CFA
                </p>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Filter */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <CardTitle className="text-base sm:text-lg">{t('dashboard.periodFilter')}</CardTitle>
            <Filter className="h-5 w-5 text-muted-foreground" />
          </div>
        </CardHeader>
        <CardContent>
          <Select value={filterPeriod} onValueChange={setFilterPeriod}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="7">{t('dashboard.last7days')}</SelectItem>
              <SelectItem value="14">{t('dashboard.last14days')}</SelectItem>
              <SelectItem value="30">{t('dashboard.last30days')}</SelectItem>
              <SelectItem value="90">{t('dashboard.last3months')}</SelectItem>
              <SelectItem value="180">{t('dashboard.last6months')}</SelectItem>
              <SelectItem value="365">{t('dashboard.thisYearLabel')}</SelectItem>
            </SelectContent>
          </Select>
          
          <div className="mt-4 p-3 sm:p-4 rounded-lg bg-muted/50 border">
            <p className="text-sm font-medium text-muted-foreground mb-2">
              {t('dashboard.periodSummary')} - {getPeriodLabel(filterPeriod)}
            </p>
            <div className="grid grid-cols-3 gap-2 sm:gap-4 text-center">
              <div>
                <p className="text-sm sm:text-lg font-bold text-accent">{periodTotalIncome.toFixed(0)}</p>
                <p className="text-xs text-muted-foreground">{t('dashboard.revenue')}</p>
              </div>
              <div>
                <p className="text-sm sm:text-lg font-bold text-destructive">{periodTotalExpenses.toFixed(0)}</p>
                <p className="text-xs text-muted-foreground">{t('dashboard.expensesLabel')}</p>
              </div>
              <div>
                <p className={`text-sm sm:text-lg font-bold ${periodTotalIncome - periodTotalExpenses >= 0 ? 'text-accent' : 'text-destructive'}`}>
                  {(periodTotalIncome - periodTotalExpenses).toFixed(0)}
                </p>
                <p className="text-xs text-muted-foreground">{t('dashboard.profit')}</p>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Charts */}
      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-sm sm:text-base">{t('dashboard.evolution')} - {getPeriodLabel(filterPeriod)}</CardTitle>
          </CardHeader>
          <CardContent className="p-2 sm:p-6 pt-0">
            <ResponsiveContainer width="100%" height={250}>
              <LineChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
                <XAxis dataKey="date" className="text-xs" tick={{ fontSize: 10 }} />
                <YAxis className="text-xs" tick={{ fontSize: 10 }} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Line type="monotone" dataKey="recettes" stroke="hsl(var(--accent))" strokeWidth={2} name={t('dashboard.revenue')} />
                <Line type="monotone" dataKey="dépenses" stroke="hsl(var(--destructive))" strokeWidth={2} name={t('dashboard.expensesLabel')} />
              </LineChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-sm sm:text-base">{t('dashboard.expensesByCategory')}</CardTitle>
          </CardHeader>
          <CardContent className="p-2 sm:p-6 pt-0">
            {expenseByCategoryData.length > 0 ? (
              <ResponsiveContainer width="100%" height={250}>
                <PieChart>
                  <Pie data={expenseByCategoryData} cx="50%" cy="50%" innerRadius={40} outerRadius={80} paddingAngle={2} dataKey="value"
                    label={({ name, percent }) => `${name} (${(percent * 100).toFixed(0)}%)`} labelLine={true}>
                    {expenseByCategoryData.map((entry, index) => (<Cell key={`cell-${index}`} fill={getCategoryColor(entry.name)} />))}
                  </Pie>
                  <Tooltip formatter={(value: number) => `${value.toFixed(0)} CFA`} />
                </PieChart>
              </ResponsiveContainer>
            ) : (
              <div className="flex items-center justify-center h-[250px] text-muted-foreground">{t('dashboard.noDataPeriod')}</div>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm sm:text-base">{t('dashboard.monthlyRevenue')}</CardTitle>
        </CardHeader>
        <CardContent className="p-2 sm:p-6 pt-0">
          <ResponsiveContainer width="100%" height={300}>
            <BarChart data={monthlyRevenueData}>
              <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
              <XAxis dataKey="month" className="text-xs" tick={{ fontSize: 10 }} />
              <YAxis className="text-xs" tick={{ fontSize: 10 }} />
              <Tooltip formatter={(value: number) => `${value.toFixed(0)} CFA`} />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Bar dataKey="revenus" fill="hsl(var(--accent))" name={t('dashboard.revenue')} radius={[4, 4, 0, 0]} />
              <Bar dataKey="dépenses" fill="hsl(var(--destructive))" name={t('dashboard.expensesLabel')} radius={[4, 4, 0, 0]} />
              <Bar dataKey="bénéfice" fill="hsl(var(--primary))" name={t('dashboard.profit')} radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm sm:text-base">{t('dashboard.dailyReport')} - {getPeriodLabel(filterPeriod)}</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-3 max-h-[500px] overflow-y-auto">
            {dailyReport.length === 0 ? (
              <p className="text-center text-muted-foreground py-8">{t('dashboard.noDataPeriod')}</p>
            ) : (
              dailyReport.map((day) => (
                <div key={day.date} className={`flex flex-col sm:flex-row sm:items-center justify-between p-3 sm:p-4 rounded-lg border ${
                  day.dépenses > day.recettes ? 'bg-destructive/5 border-destructive/20' : 'bg-accent/5 border-accent/20'
                }`}>
                  <div className="flex-1">
                    <p className="font-semibold text-foreground text-sm sm:text-base">
                      {format(new Date(day.date), "EEEE dd MMMM yyyy", { locale: dateFnsLocale })}
                    </p>
                    <div className="flex gap-3 sm:gap-4 mt-1 text-xs sm:text-sm">
                      <span className="text-accent">{t('dashboard.revenue')}: {day.recettes.toFixed(0)}</span>
                      <span className="text-destructive">{t('dashboard.expensesLabel')}: {day.dépenses.toFixed(0)}</span>
                    </div>
                  </div>
                  <div className={`text-base sm:text-lg font-bold mt-1 sm:mt-0 ${day.net >= 0 ? 'text-accent' : 'text-destructive'}`}>
                    {day.net >= 0 ? '+' : ''}{day.net.toFixed(0)} CFA
                  </div>
                </div>
              ))
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
};

export default Dashboard;
