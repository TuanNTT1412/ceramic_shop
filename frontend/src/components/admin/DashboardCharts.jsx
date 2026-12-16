import React, { useEffect, useMemo, useRef } from 'react';
import Chart from 'chart.js/auto';
import { Skeleton } from '../ui';
import { formatCurrency } from '../../utils/format';

const STATUS_META = {
  PENDING: { label: 'Chờ xác nhận', color: '#d97706' },
  PROCESSING: { label: 'Đang chuẩn bị', color: '#0284c7' },
  SHIPPING: { label: 'Đang giao', color: '#4f46e5' },
  READY_FOR_PICKUP: { label: 'Chờ lấy tại quầy', color: '#0d9488' },
  COMPLETED: { label: 'Hoàn thành', color: '#15803d' },
  CANCELED: { label: 'Đã hủy', color: '#be123c' },
};

const PAYMENT_META = {
  COD: { label: 'Thanh toán COD', color: '#9a5026' },
  VNPAY: { label: 'VNPay', color: '#1d4ed8' },
  PAYOS: { label: 'PayOS', color: '#0f766e' },
};

const centerTextPlugin = {
  id: 'ceramicCenterText',
  afterDraw(chart) {
    const meta = chart.options?.plugins?.ceramicCenterText;
    if (!meta?.primary) return;
    const { ctx, chartArea } = chart;
    if (!chartArea) return;
    const cx = (chartArea.left + chartArea.right) / 2;
    const cy = (chartArea.top + chartArea.bottom) / 2;

    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#2c221e';
    ctx.font = '700 22px system-ui, -apple-system, sans-serif';
    ctx.fillText(String(meta.primary), cx, cy - 8);

    if (meta.secondary) {
      ctx.fillStyle = '#78716c';
      ctx.font = '600 10px system-ui, -apple-system, sans-serif';
      ctx.fillText(String(meta.secondary).toUpperCase(), cx, cy + 12);
    }
    ctx.restore();
  },
};

function ChartCanvas({ type, data, options, plugins = [], ariaLabel }) {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;

    const instance = new Chart(canvas, { type, data, options, plugins });
    return () => {
      instance.destroy();
    };
  }, [type, data, options, plugins]);

  return <canvas ref={canvasRef} aria-label={ariaLabel} role="img" />;
}

function EmptyChart({ message }) {
  return (
    <div className="h-full min-h-[200px] flex items-center justify-center text-xs text-on-surface-variant text-center px-4">
      {message}
    </div>
  );
}

function DoughnutBreakdownLegend({ items }) {
  const total = items.reduce((sum, item) => sum + item.value, 0);
  return (
    <div className="mt-3 pt-3 border-t border-outline-variant/20 space-y-1.5">
      {items.map((item) => {
        const pct = total > 0 ? Math.round((item.value / total) * 100) : 0;
        return (
          <div key={item.label} className="flex items-center justify-between text-xs">
            <div className="flex items-center gap-2 min-w-0">
              <span
                className="w-2.5 h-2.5 rounded-full shrink-0"
                style={{ backgroundColor: item.color }}
              />
              <span className="text-on-surface truncate">{item.label}</span>
            </div>
            <div className="flex items-center gap-2 shrink-0 font-mono text-[11px]">
              <span className="font-semibold text-on-surface">{item.detail}</span>
              <span className="text-on-surface-variant w-9 text-right">{pct}%</span>
            </div>
          </div>
        );
      })}
    </div>
  );
}

export const DashboardCharts = ({
  days,
  onDaysChange,
  charts,
  isLoading,
  hasError,
}) => {
  const dailySeries = useMemo(() => charts?.dailySeries || [], [charts]);
  const statusBreakdown = useMemo(
    () => (charts?.orderStatusBreakdown || []).filter((item) => item.count > 0),
    [charts],
  );
  const paymentBreakdown = useMemo(
    () => (charts?.paymentMethodBreakdown || []).filter((item) => item.count > 0),
    [charts],
  );
  const topProducts = useMemo(() => charts?.topProducts || [], [charts]);

  const periodTotals = useMemo(() => ({
    revenue: dailySeries.reduce((sum, d) => sum + (d.revenue || 0), 0),
    orders: dailySeries.reduce((sum, d) => sum + (d.orders || 0), 0),
    statusTotal: statusBreakdown.reduce((sum, item) => sum + item.count, 0),
    paymentTotal: paymentBreakdown.reduce((sum, item) => sum + item.count, 0),
  }), [dailySeries, statusBreakdown, paymentBreakdown]);

  const maxDailyOrders = useMemo(
    () => dailySeries.reduce((max, d) => Math.max(max, d.orders || 0), 0),
    [dailySeries],
  );

  const revenueChartData = useMemo(() => ({
    labels: dailySeries.map((d) => d.label),
    datasets: [
      {
        type: 'bar',
        label: 'Doanh thu (₫)',
        data: dailySeries.map((d) => d.revenue),
        backgroundColor: (ctx) => {
          const { chart } = ctx;
          const { ctx: c, chartArea } = chart;
          if (!chartArea) return 'rgba(154, 80, 38, 0.8)';
          const grad = c.createLinearGradient(0, chartArea.top, 0, chartArea.bottom);
          grad.addColorStop(0, 'rgba(154, 80, 38, 0.92)');
          grad.addColorStop(1, 'rgba(154, 80, 38, 0.45)');
          return grad;
        },
        hoverBackgroundColor: '#9a5026',
        borderRadius: { topLeft: 6, topRight: 6 },
        borderSkipped: false,
        barThickness: days === 30 ? 10 : 26,
        yAxisID: 'y',
        order: 2,
      },
      {
        type: 'line',
        label: 'Số đơn hàng',
        data: dailySeries.map((d) => d.orders),
        borderColor: '#15803d',
        backgroundColor: 'rgba(21, 128, 61, 0.08)',
        pointBackgroundColor: '#ffffff',
        pointBorderColor: '#15803d',
        pointBorderWidth: 2,
        borderWidth: 2,
        pointRadius: 3.5,
        pointHoverRadius: 5.5,
        tension: 0.32,
        yAxisID: 'y1',
        order: 1,
      },
    ],
  }), [dailySeries, days]);

  const revenueChartOptions = useMemo(() => ({
    responsive: true,
    maintainAspectRatio: false,
    interaction: { mode: 'index', intersect: false },
    plugins: {
      legend: {
        position: 'top',
        align: 'end',
        labels: {
          boxWidth: 10,
          boxHeight: 10,
          usePointStyle: true,
          padding: 14,
          font: { size: 11 },
        },
      },
      tooltip: {
        backgroundColor: 'rgba(28, 25, 23, 0.92)',
        padding: 10,
        cornerRadius: 8,
        callbacks: {
          label: (ctx) => {
            if (ctx.dataset.yAxisID === 'y') {
              return ` Doanh thu: ${formatCurrency(ctx.parsed.y)}`;
            }
            return ` Số đơn: ${ctx.parsed.y} đơn`;
          },
        },
      },
    },
    scales: {
      x: {
        border: { display: false },
        grid: { display: false },
        ticks: { font: { size: 11 }, color: '#78716c', maxRotation: 0, autoSkip: true, maxTicksLimit: 10 },
      },
      y: {
        type: 'linear',
        position: 'left',
        beginAtZero: true,
        grace: '15%',
        border: { display: false, dash: [4, 4] },
        ticks: {
          font: { size: 11 },
          color: '#78716c',
          callback: (value) => {
            if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}tr`;
            if (value >= 1_000) return `${Math.round(value / 1_000)}k`;
            return value;
          },
        },
        grid: { color: 'rgba(120, 113, 108, 0.12)' },
      },
      y1: {
        type: 'linear',
        position: 'right',
        beginAtZero: true,
        suggestedMax: Math.max(4, maxDailyOrders * 2),
        border: { display: false },
        ticks: { stepSize: 1, precision: 0, font: { size: 11 }, color: '#15803d' },
        grid: { drawOnChartArea: false },
      },
    },
  }), [maxDailyOrders]);

  const statusLegendItems = useMemo(() => statusBreakdown.map((item) => ({
    label: STATUS_META[item.status]?.label || item.status,
    color: STATUS_META[item.status]?.color || '#64748b',
    value: item.count,
    detail: `${item.count} đơn`,
  })), [statusBreakdown]);

  const statusChartData = useMemo(() => ({
    labels: statusLegendItems.map((i) => i.label),
    datasets: [
      {
        data: statusLegendItems.map((i) => i.value),
        backgroundColor: statusLegendItems.map((i) => i.color),
        borderWidth: 3,
        borderColor: '#ffffff',
        hoverOffset: 4,
      },
    ],
  }), [statusLegendItems]);

  const statusChartOptions = useMemo(() => ({
    responsive: true,
    maintainAspectRatio: false,
    cutout: '72%',
    plugins: {
      legend: { display: false },
      ceramicCenterText: {
        primary: periodTotals.statusTotal,
        secondary: 'Tổng đơn',
      },
      tooltip: {
        backgroundColor: 'rgba(28, 25, 23, 0.92)',
        padding: 10,
        cornerRadius: 8,
      },
    },
  }), [periodTotals.statusTotal]);

  const topProductsData = useMemo(() => ({
    labels: topProducts.map((p) => (
      p.productName.length > 28 ? `${p.productName.slice(0, 28)}…` : p.productName
    )),
    datasets: [
      {
        label: 'Doanh thu (₫)',
        data: topProducts.map((p) => p.revenue),
        backgroundColor: [
          '#9a5026',
          '#b45309',
          '#c26a2b',
          '#d97706',
          '#e09145',
        ],
        borderRadius: 6,
        barThickness: 22,
      },
    ],
  }), [topProducts]);

  const topProductsOptions = useMemo(() => ({
    indexAxis: 'y',
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: { display: false },
      tooltip: {
        backgroundColor: 'rgba(28, 25, 23, 0.92)',
        padding: 10,
        cornerRadius: 8,
        callbacks: {
          title: (items) => topProducts[items[0]?.dataIndex ?? 0]?.productName || '',
          label: (ctx) => {
            const item = topProducts[ctx.dataIndex];
            return ` ${formatCurrency(ctx.parsed.x)} · ${item?.quantity || 0} sản phẩm`;
          },
        },
      },
    },
    scales: {
      x: {
        beginAtZero: true,
        grace: '12%',
        border: { display: false, dash: [4, 4] },
        ticks: {
          font: { size: 11 },
          color: '#78716c',
          callback: (value) => {
            if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}tr`;
            if (value >= 1_000) return `${Math.round(value / 1_000)}k`;
            return value;
          },
        },
        grid: { color: 'rgba(120, 113, 108, 0.12)' },
      },
      y: {
        border: { display: false },
        grid: { display: false },
        ticks: { font: { size: 11, weight: '500' }, color: '#2c221e' },
      },
    },
  }), [topProducts]);

  const paymentLegendItems = useMemo(() => paymentBreakdown.map((item) => ({
    label: PAYMENT_META[item.method]?.label || item.method,
    color: PAYMENT_META[item.method]?.color || '#64748b',
    value: item.count,
    detail: `${item.count} đơn · ${formatCurrency(item.amount)}`,
  })), [paymentBreakdown]);

  const paymentChartData = useMemo(() => ({
    labels: paymentLegendItems.map((i) => i.label),
    datasets: [
      {
        data: paymentLegendItems.map((i) => i.value),
        backgroundColor: paymentLegendItems.map((i) => i.color),
        borderWidth: 3,
        borderColor: '#ffffff',
        hoverOffset: 4,
      },
    ],
  }), [paymentLegendItems]);

  const paymentChartOptions = useMemo(() => ({
    responsive: true,
    maintainAspectRatio: false,
    cutout: '72%',
    plugins: {
      legend: { display: false },
      ceramicCenterText: {
        primary: periodTotals.paymentTotal,
        secondary: 'Đơn hợp lệ',
      },
      tooltip: {
        backgroundColor: 'rgba(28, 25, 23, 0.92)',
        padding: 10,
        cornerRadius: 8,
        callbacks: {
          label: (ctx) => {
            const item = paymentBreakdown[ctx.dataIndex];
            return ` ${item?.count || 0} đơn (${formatCurrency(item?.amount || 0)})`;
          },
        },
      },
    },
  }), [periodTotals.paymentTotal, paymentBreakdown]);

  const doughnutPlugins = useMemo(() => [centerTextPlugin], []);

  return (
    <section className="space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <span className="w-1.5 h-4 bg-primary rounded-full"></span>
          <h2 className="text-base font-headline font-bold text-on-surface">
            Biểu Đồ Phân Tích Bán Hàng
          </h2>
        </div>

        <div className="inline-flex rounded-xl border border-outline-variant/40 bg-surface-container-lowest p-1 text-xs font-semibold">
          {[7, 30].map((option) => (
            <button
              key={option}
              type="button"
              onClick={() => onDaysChange(option)}
              className={`px-3 py-1 rounded-lg transition-colors cursor-pointer ${
                days === option
                  ? 'bg-primary text-white shadow-xs'
                  : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              {option} ngày
            </button>
          ))}
        </div>
      </div>

      {hasError && (
        <p role="alert" className="text-xs text-error">
          Không thể tải dữ liệu biểu đồ. Vui lòng thử lại sau.
        </p>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 bg-surface-container-lowest p-5 rounded-2xl border border-outline-variant/30 shadow-xs flex flex-col justify-between">
          <div className="flex flex-wrap items-baseline justify-between gap-2 mb-3">
            <div>
              <h3 className="font-headline text-sm font-bold text-on-surface">
                Doanh Thu &amp; Số Đơn Theo Ngày ({days} ngày qua)
              </h3>
              <p className="text-[11px] text-on-surface-variant mt-0.5">
                Tổng doanh thu: <span className="font-semibold text-primary">{formatCurrency(periodTotals.revenue)}</span> ·{' '}
                <span className="font-semibold text-emerald-700">{periodTotals.orders} đơn hợp lệ</span>
              </p>
            </div>
          </div>
          <div className="h-[260px]">
            {isLoading && !charts ? (
              <Skeleton className="w-full h-full rounded-xl" />
            ) : dailySeries.length === 0 ? (
              <EmptyChart message="Chưa có dữ liệu đơn hàng trong khoảng thời gian này." />
            ) : (
              <ChartCanvas
                type="bar"
                data={revenueChartData}
                options={revenueChartOptions}
                ariaLabel={`Biểu đồ doanh thu và số đơn ${days} ngày qua`}
              />
            )}
          </div>
        </div>

        <div className="bg-surface-container-lowest p-5 rounded-2xl border border-outline-variant/30 shadow-xs flex flex-col justify-between">
          <h3 className="font-headline text-sm font-bold text-on-surface mb-2">
            Cơ Cấu Trạng Thái Đơn ({days} ngày)
          </h3>
          <div className="h-[185px]">
            {isLoading && !charts ? (
              <Skeleton className="w-full h-full rounded-xl" />
            ) : statusBreakdown.length === 0 ? (
              <EmptyChart message="Chưa có đơn hàng nào trong khoảng thời gian này." />
            ) : (
              <ChartCanvas
                type="doughnut"
                data={statusChartData}
                options={statusChartOptions}
                plugins={doughnutPlugins}
                ariaLabel="Biểu đồ cơ cấu trạng thái đơn hàng"
              />
            )}
          </div>
          {statusLegendItems.length > 0 && <DoughnutBreakdownLegend items={statusLegendItems} />}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-surface-container-lowest p-5 rounded-2xl border border-outline-variant/30 shadow-xs flex flex-col justify-between">
          <h3 className="font-headline text-sm font-bold text-on-surface mb-3">
            Top 5 Tác Phẩm Bán Chạy ({days} ngày)
          </h3>
          <div className="h-[240px]">
            {isLoading && !charts ? (
              <Skeleton className="w-full h-full rounded-xl" />
            ) : topProducts.length === 0 ? (
              <EmptyChart message="Chưa có sản phẩm nào phát sinh đơn hợp lệ." />
            ) : (
              <ChartCanvas
                type="bar"
                data={topProductsData}
                options={topProductsOptions}
                ariaLabel="Biểu đồ top 5 tác phẩm bán chạy"
              />
            )}
          </div>
        </div>

        <div className="bg-surface-container-lowest p-5 rounded-2xl border border-outline-variant/30 shadow-xs flex flex-col justify-between">
          <h3 className="font-headline text-sm font-bold text-on-surface mb-2">
            Phương Thức Thanh Toán ({days} ngày)
          </h3>
          <div className="h-[185px]">
            {isLoading && !charts ? (
              <Skeleton className="w-full h-full rounded-xl" />
            ) : paymentBreakdown.length === 0 ? (
              <EmptyChart message="Chưa có giao dịch thanh toán trong khoảng thời gian này." />
            ) : (
              <ChartCanvas
                type="doughnut"
                data={paymentChartData}
                options={paymentChartOptions}
                plugins={doughnutPlugins}
                ariaLabel="Biểu đồ phương thức thanh toán"
              />
            )}
          </div>
          {paymentLegendItems.length > 0 && <DoughnutBreakdownLegend items={paymentLegendItems} />}
        </div>
      </div>
    </section>
  );
};

export default DashboardCharts;
