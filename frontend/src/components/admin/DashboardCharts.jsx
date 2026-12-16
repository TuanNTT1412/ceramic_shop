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

function ChartCanvas({ type, data, options, ariaLabel }) {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;

    const instance = new Chart(canvas, { type, data, options });
    return () => {
      instance.destroy();
    };
  }, [type, data, options]);

  return <canvas ref={canvasRef} aria-label={ariaLabel} role="img" />;
}

function EmptyChart({ message }) {
  return (
    <div className="h-full min-h-[220px] flex items-center justify-center text-xs text-on-surface-variant text-center px-4">
      {message}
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

  const revenueChartData = useMemo(() => ({
    labels: dailySeries.map((d) => d.label),
    datasets: [
      {
        type: 'bar',
        label: 'Doanh thu (₫)',
        data: dailySeries.map((d) => d.revenue),
        backgroundColor: 'rgba(154, 80, 38, 0.78)',
        hoverBackgroundColor: '#9a5026',
        borderRadius: 6,
        yAxisID: 'y',
        order: 2,
      },
      {
        type: 'line',
        label: 'Số đơn hàng',
        data: dailySeries.map((d) => d.orders),
        borderColor: '#15803d',
        backgroundColor: '#15803d',
        borderWidth: 2.5,
        pointRadius: 3,
        pointHoverRadius: 5,
        tension: 0.3,
        yAxisID: 'y1',
        order: 1,
      },
    ],
  }), [dailySeries]);

  const revenueChartOptions = useMemo(() => ({
    responsive: true,
    maintainAspectRatio: false,
    interaction: { mode: 'index', intersect: false },
    plugins: {
      legend: {
        position: 'top',
        align: 'end',
        labels: { boxWidth: 12, font: { size: 11 } },
      },
      tooltip: {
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
        grid: { display: false },
        ticks: { font: { size: 11 }, maxRotation: 0, autoSkip: true, maxTicksLimit: 10 },
      },
      y: {
        type: 'linear',
        position: 'left',
        beginAtZero: true,
        ticks: {
          font: { size: 11 },
          callback: (value) => {
            if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}tr`;
            if (value >= 1_000) return `${Math.round(value / 1_000)}k`;
            return value;
          },
        },
        grid: { color: 'rgba(148, 163, 184, 0.16)' },
      },
      y1: {
        type: 'linear',
        position: 'right',
        beginAtZero: true,
        ticks: { stepSize: 1, precision: 0, font: { size: 11 } },
        grid: { drawOnChartArea: false },
      },
    },
  }), []);

  const statusChartData = useMemo(() => ({
    labels: statusBreakdown.map((item) => STATUS_META[item.status]?.label || item.status),
    datasets: [
      {
        data: statusBreakdown.map((item) => item.count),
        backgroundColor: statusBreakdown.map((item) => STATUS_META[item.status]?.color || '#64748b'),
        borderWidth: 2,
        borderColor: '#ffffff',
      },
    ],
  }), [statusBreakdown]);

  const doughnutOptions = useMemo(() => ({
    responsive: true,
    maintainAspectRatio: false,
    cutout: '62%',
    plugins: {
      legend: {
        position: 'bottom',
        labels: { boxWidth: 10, padding: 12, font: { size: 11 } },
      },
    },
  }), []);

  const topProductsData = useMemo(() => ({
    labels: topProducts.map((p) => (
      p.productName.length > 26 ? `${p.productName.slice(0, 26)}…` : p.productName
    )),
    datasets: [
      {
        label: 'Doanh thu (₫)',
        data: topProducts.map((p) => p.revenue),
        backgroundColor: 'rgba(180, 83, 9, 0.82)',
        hoverBackgroundColor: '#b45309',
        borderRadius: 6,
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
        callbacks: {
          title: (items) => {
            const idx = items[0]?.dataIndex ?? 0;
            return topProducts[idx]?.productName || '';
          },
          label: (ctx) => {
            const item = topProducts[ctx.dataIndex];
            return ` ${formatCurrency(ctx.parsed.x)} (${item?.quantity || 0} sp)`;
          },
        },
      },
    },
    scales: {
      x: {
        beginAtZero: true,
        ticks: {
          font: { size: 11 },
          callback: (value) => {
            if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}tr`;
            if (value >= 1_000) return `${Math.round(value / 1_000)}k`;
            return value;
          },
        },
        grid: { color: 'rgba(148, 163, 184, 0.16)' },
      },
      y: {
        grid: { display: false },
        ticks: { font: { size: 11 } },
      },
    },
  }), [topProducts]);

  const paymentChartData = useMemo(() => ({
    labels: paymentBreakdown.map((item) => PAYMENT_META[item.method]?.label || item.method),
    datasets: [
      {
        data: paymentBreakdown.map((item) => item.count),
        backgroundColor: paymentBreakdown.map((item) => PAYMENT_META[item.method]?.color || '#64748b'),
        borderWidth: 2,
        borderColor: '#ffffff',
      },
    ],
  }), [paymentBreakdown]);

  const paymentChartOptions = useMemo(() => ({
    ...doughnutOptions,
    plugins: {
      ...doughnutOptions.plugins,
      tooltip: {
        callbacks: {
          label: (ctx) => {
            const item = paymentBreakdown[ctx.dataIndex];
            return ` ${item?.count || 0} đơn (${formatCurrency(item?.amount || 0)})`;
          },
        },
      },
    },
  }), [doughnutOptions, paymentBreakdown]);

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
              className={`px-3 py-1 rounded-lg transition-colors ${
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
        <div className="lg:col-span-2 bg-surface-container-lowest p-5 rounded-2xl border border-outline-variant/30 shadow-xs">
          <div className="flex items-center justify-between mb-3">
            <h3 className="font-headline text-sm font-bold text-on-surface">
              Doanh Thu &amp; Số Đơn Theo Ngày ({days} ngày qua)
            </h3>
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

        <div className="bg-surface-container-lowest p-5 rounded-2xl border border-outline-variant/30 shadow-xs">
          <h3 className="font-headline text-sm font-bold text-on-surface mb-3">
            Cơ Cấu Trạng Thái Đơn ({days} ngày)
          </h3>
          <div className="h-[260px]">
            {isLoading && !charts ? (
              <Skeleton className="w-full h-full rounded-xl" />
            ) : statusBreakdown.length === 0 ? (
              <EmptyChart message="Chưa có đơn hàng nào trong khoảng thời gian này." />
            ) : (
              <ChartCanvas
                type="doughnut"
                data={statusChartData}
                options={doughnutOptions}
                ariaLabel="Biểu đồ cơ cấu trạng thái đơn hàng"
              />
            )}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-surface-container-lowest p-5 rounded-2xl border border-outline-variant/30 shadow-xs">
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

        <div className="bg-surface-container-lowest p-5 rounded-2xl border border-outline-variant/30 shadow-xs">
          <h3 className="font-headline text-sm font-bold text-on-surface mb-3">
            Phương Thức Thanh Toán ({days} ngày)
          </h3>
          <div className="h-[240px]">
            {isLoading && !charts ? (
              <Skeleton className="w-full h-full rounded-xl" />
            ) : paymentBreakdown.length === 0 ? (
              <EmptyChart message="Chưa có giao dịch thanh toán trong khoảng thời gian này." />
            ) : (
              <ChartCanvas
                type="doughnut"
                data={paymentChartData}
                options={paymentChartOptions}
                ariaLabel="Biểu đồ phương thức thanh toán"
              />
            )}
          </div>
        </div>
      </div>
    </section>
  );
};

export default DashboardCharts;
