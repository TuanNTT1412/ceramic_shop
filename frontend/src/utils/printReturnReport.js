import { jsPDF } from 'jspdf';
import html2canvas from 'html2canvas';
import { RETURN_REASONS } from '../constants';
import { formatCurrency, formatDate } from './format';

const RETURN_REASON_MAP = Object.fromEntries(RETURN_REASONS.map((item) => [item.value, item.label]));
const translateReturnReason = (reason) => RETURN_REASON_MAP[reason] || reason || '—';

const DEFECT_LABEL_MAP = {
  INTACT: 'Nguyên vẹn',
  NORMAL: 'Nguyên vẹn',
  NONE: 'Không phát hiện lỗi',
  CRACK: 'Vết nứt',
  CHIP: 'Sứt mẻ',
  STAIN: 'Vết ố / Lem màu',
  RIBBON: 'Dị vật (Ruy-băng)',
  THREAD: 'Dị vật (Sợi chỉ)',
  FOREIGN_OBJECT: 'Dị vật ngoại lai',
  DEFECT: 'Khuyết tật bề mặt',
  DEFECTIVE: 'Phát hiện hư hại',
  SEVERE_DAMAGE: 'Hư hại nặng',
  NEEDS_REVIEW: 'Cần kiểm tra thủ công',
};

const VIEW_LABEL_MAP = {
  front: 'Mặt trước',
  truoc: 'Mặt trước',
  back: 'Mặt sau',
  sau: 'Mặt sau',
  left: 'Mặt trái',
  trai: 'Mặt trái',
  right: 'Mặt phải',
  phai: 'Mặt phải',
};

const STATUS_LABEL_MAP = {
  DRAFT_INSPECTING: 'Đang chụp ảnh AI',
  TICKET_SUBMITTED: 'Chờ duyệt hoàn tiền',
  APPROVED: 'Đã duyệt hoàn tiền',
  REJECTED: 'Đã từ chối',
};

const escapeHtml = (value) =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const translateDefectType = (raw) => {
  if (!raw || typeof raw !== 'string') return 'Nguyên vẹn';
  const parts = raw
    .split(/[,;/+]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (parts.length === 0) return 'Nguyên vẹn';
  return parts
    .map((part) => DEFECT_LABEL_MAP[part.toUpperCase()] || part)
    .join(', ');
};

const translateView = (raw) => {
  if (!raw) return '—';
  const key = String(raw).trim().toLowerCase();
  return VIEW_LABEL_MAP[key] || String(raw);
};

const formatConfidence = (df) => {
  const raw = typeof df?.confidence === 'number' ? df.confidence : df?.score;
  if (typeof raw !== 'number' || Number.isNaN(raw)) return '—';
  const pct = raw <= 1 ? raw * 100 : raw;
  return `${pct.toFixed(1)}%`;
};

const buildReportHtml = (ticket, resolveImageUrl) => {
  const ai = ticket?.aiInspection || {};
  const defects = Array.isArray(ai.defectDetails) ? ai.defectDetails : [];
  const captured = ai.capturedImages || {};
  const resultImgs = ai.resultImages || {};

  const defectViews = new Set(
    defects.map((d) => String(d?.view || '').trim().toLowerCase()).filter(Boolean)
  );

  const sides = [
    { key: 'truoc', altKey: 'front', label: 'Mặt trước' },
    { key: 'sau', altKey: 'back', label: 'Mặt sau' },
    { key: 'trai', altKey: 'left', label: 'Mặt trái' },
    { key: 'phai', altKey: 'right', label: 'Mặt phải' },
  ].map((side) => {
    const rawUrl = resolveImageUrl(captured[side.key] || captured[side.altKey]);
    const annotatedUrl = resolveImageUrl(resultImgs[`annotated_${side.altKey}`]);
    const tripletUrl = resolveImageUrl(resultImgs[side.altKey]);
    const hasDefect = defectViews.has(side.altKey) || defectViews.has(side.key);

    // Góc có lỗi ưu tiên ảnh khoanh vùng lỗi; góc sạch ưu tiên ảnh chụp gốc
    const primaryUrl = hasDefect
      ? annotatedUrl || tripletUrl || rawUrl
      : rawUrl || annotatedUrl || tripletUrl;
    const fallbackUrl = primaryUrl === rawUrl ? annotatedUrl || '' : rawUrl || '';
    const badgeText = hasDefect ? 'Có khuyết tật — Ảnh khoanh lỗi' : 'Nguyên vẹn — Ảnh gốc';

    return {
      ...side,
      hasDefect,
      primaryUrl: primaryUrl || '',
      fallbackUrl: fallbackUrl || '',
      badgeText,
    };
  });

  const returnCode = ticket?.returnCode || 'N/A';
  const orderCode = ticket?.order?.orderCode || 'N/A';
  const customerName = ticket?.customer?.name || 'Khách vãng lai';
  const customerEmail = ticket?.customer?.email || '';
  const productName = ticket?.orderDetail?.productName || 'Tác phẩm gốm sứ';
  const itemValue =
    ticket?.orderDetail?.subTotal ??
    (ticket?.orderDetail?.unitPrice
      ? ticket.orderDetail.unitPrice * (ticket.orderDetail.quantity || 1)
      : null);
  const statusLabel = STATUS_LABEL_MAP[ticket?.status] || ticket?.status || '—';
  const damagePct = `${(Number(ai.aiDamageScore || 0) * 100).toFixed(1)}%`;
  const hasDamage = Boolean(ai.aiDetectedDamage);
  const defectTypeText = translateDefectType(ai.aiDefectType || (hasDamage ? 'DEFECT' : 'INTACT'));
  const estimatedRefund = formatCurrency(ai.estimatedRefundAmount || 0);
  const approvedRefund =
    ticket?.refund?.refundAmount != null ? formatCurrency(ticket.refund.refundAmount) : null;
  const adminNote = ticket?.refund?.adminNote || ticket?.adminNote || '';
  const exportedAt = formatDate(new Date().toISOString(), true);
  const submittedAt = ticket?.createdAt ? formatDate(ticket.createdAt, true) : '—';
  const docTitle = `BienBanGiamDinh_${String(returnCode).replace(/[^A-Za-z0-9_-]/g, '')}`;

  const defectTableHtml =
    defects.length > 0
      ? `
        <table class="defect-table">
          <thead>
            <tr>
              <th style="width: 8%; text-align: center;">STT</th>
              <th style="width: 34%;">Loại khuyết tật</th>
              <th style="width: 22%;">Góc chụp</th>
              <th style="width: 18%; text-align: right;">Diện tích</th>
              <th style="width: 18%; text-align: right;">Độ tin cậy</th>
            </tr>
          </thead>
          <tbody>
            ${defects
              .map(
                (df, idx) => `
              <tr>
                <td style="text-align: center;">${idx + 1}</td>
                <td><strong>${escapeHtml(translateDefectType(df.label || df.category || 'DEFECT'))}</strong></td>
                <td>${escapeHtml(translateView(df.view))}</td>
                <td style="text-align: right;">${
                  typeof df.area_pixels === 'number' ? `${Math.round(df.area_pixels)} px` : '—'
                }</td>
                <td style="text-align: right;">${escapeHtml(formatConfidence(df))}</td>
              </tr>`
              )
              .join('')}
          </tbody>
        </table>`
      : `<div class="clean-banner">Không phát hiện khuyết tật trên cả 4 góc chụp (0 cảnh báo).</div>`;

  const photosHtml = sides
    .map(
      (side) => `
      <div class="photo-card ${side.hasDefect ? 'photo-defect' : ''}">
        <div class="photo-frame">
          ${
            side.primaryUrl
              ? `<img crossorigin="anonymous" src="${escapeHtml(side.primaryUrl)}" alt="${escapeHtml(side.label)}" ${
                  side.fallbackUrl
                    ? `onerror="if(this.dataset.fb){this.src=this.dataset.fb;this.dataset.fb='';}" data-fb="${escapeHtml(side.fallbackUrl)}"`
                    : ''
                } />`
              : `<div class="photo-empty">Không có ảnh</div>`
          }
        </div>
        <div class="photo-caption">
          <span class="photo-side">${escapeHtml(side.label)}</span>
          <span class="photo-badge ${side.hasDefect ? 'badge-danger' : 'badge-ok'}">${escapeHtml(
            side.badgeText
          )}</span>
        </div>
      </div>`
    )
    .join('');

  return {
    docTitle,
    html: `<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="UTF-8" />
  <title>${escapeHtml(docTitle)}</title>
  <style>
    @page {
      size: A4 portrait;
      margin: 12mm;
    }
    * {
      box-sizing: border-box;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    body {
      width: 794px;
      margin: 0;
      padding: 26px 34px;
      font-family: "Times New Roman", "Segoe UI", Arial, serif;
      color: #1c1917;
      font-size: 10.5pt;
      line-height: 1.35;
      background: #ffffff;
    }
    .header {
      display: flex;
      justify-content: space-between;
      align-items: flex-end;
      border-bottom: 2px solid #8b4513;
      padding-bottom: 8px;
      margin-bottom: 12px;
    }
    .brand-name {
      font-size: 12pt;
      font-weight: 700;
      color: #8b4513;
      letter-spacing: 0.4px;
      text-transform: uppercase;
    }
    .brand-sub {
      font-size: 9pt;
      color: #57534e;
    }
    .report-title-wrap {
      text-align: right;
    }
    .report-title {
      font-size: 14pt;
      font-weight: 700;
      color: #1c1917;
      text-transform: uppercase;
      margin: 0;
    }
    .report-meta {
      font-size: 9pt;
      color: #57534e;
      margin-top: 2px;
    }
    .section-title {
      font-size: 10.5pt;
      font-weight: 700;
      text-transform: uppercase;
      color: #8b4513;
      margin: 10px 0 6px;
      padding-left: 7px;
      border-left: 3px solid #8b4513;
    }
    .info-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 6px 14px;
      background: #fafaf9;
      border: 1px solid #e7e5e4;
      border-radius: 6px;
      padding: 8px 10px;
      font-size: 10pt;
    }
    .info-row {
      display: flex;
      gap: 6px;
    }
    .info-label {
      color: #57534e;
      min-width: 96px;
      flex-shrink: 0;
    }
    .info-val {
      font-weight: 600;
      color: #1c1917;
      word-break: break-word;
    }
    .info-full {
      grid-column: 1 / -1;
      border-top: 1px dashed #e7e5e4;
      padding-top: 5px;
      margin-top: 2px;
    }
    .kpi-grid {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 8px;
      margin-bottom: 8px;
    }
    .kpi-card {
      border: 1px solid #e7e5e4;
      border-radius: 6px;
      padding: 7px 9px;
      background: #ffffff;
    }
    .kpi-label {
      font-size: 8.5pt;
      text-transform: uppercase;
      color: #57534e;
    }
    .kpi-val {
      font-size: 11pt;
      font-weight: 700;
      margin-top: 2px;
    }
    .text-danger { color: #b91c1c; }
    .text-ok { color: #047857; }
    .refund-bar {
      display: flex;
      justify-content: space-between;
      align-items: center;
      flex-wrap: wrap;
      gap: 8px;
      background: #fffbeb;
      border: 1px solid #fde68a;
      border-radius: 6px;
      padding: 7px 10px;
      font-size: 10.5pt;
    }
    .refund-amount {
      font-weight: 700;
      font-size: 11.5pt;
      color: #8b4513;
    }
    .defect-table {
      width: 100%;
      border-collapse: collapse;
      font-size: 9.8pt;
      margin-top: 4px;
    }
    .defect-table th,
    .defect-table td {
      border: 1px solid #d6d3d1;
      padding: 5px 7px;
      text-align: left;
    }
    .defect-table th {
      background: #f5f5f4;
      font-size: 9pt;
      text-transform: uppercase;
      color: #44403c;
    }
    .clean-banner {
      background: #ecfdf5;
      border: 1px solid #a7f3d0;
      color: #065f46;
      border-radius: 6px;
      padding: 7px 10px;
      font-size: 10pt;
      font-weight: 600;
    }
    .photo-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 8px;
      margin-top: 4px;
    }
    .photo-card {
      border: 1px solid #d6d3d1;
      border-radius: 6px;
      overflow: hidden;
      background: #ffffff;
      break-inside: avoid;
      page-break-inside: avoid;
    }
    .photo-card.photo-defect {
      border-color: #fca5a5;
    }
    .photo-frame {
      width: 100%;
      height: 50mm;
      background: #fafaf9;
      display: flex;
      align-items: center;
      justify-content: center;
      overflow: hidden;
    }
    .photo-frame img {
      width: 100%;
      height: 100%;
      object-fit: contain;
      display: block;
    }
    .photo-empty {
      font-size: 9.5pt;
      color: #78716c;
      font-style: italic;
    }
    .photo-caption {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: 4px 8px;
      border-top: 1px solid #e7e5e4;
      background: #ffffff;
      font-size: 9pt;
    }
    .photo-side {
      font-weight: 700;
      color: #1c1917;
    }
    .photo-badge {
      font-size: 8pt;
      font-weight: 600;
      padding: 1px 6px;
      border-radius: 999px;
    }
    .badge-danger {
      background: #fee2e2;
      color: #991b1b;
    }
    .badge-ok {
      background: #d1fae5;
      color: #065f46;
    }
    .note-box {
      margin-top: 8px;
      padding: 6px 10px;
      border: 1px solid #e7e5e4;
      border-radius: 6px;
      background: #fafaf9;
      font-size: 9.5pt;
      break-inside: avoid;
    }
    .sign-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 20px;
      margin-top: 14px;
      text-align: center;
      font-size: 10pt;
      break-inside: avoid;
      page-break-inside: avoid;
    }
    .sign-title {
      font-weight: 700;
    }
    .sign-sub {
      font-size: 8.8pt;
      font-style: italic;
      color: #57534e;
    }
    .sign-space {
      height: 18mm;
    }
    .footer {
      margin-top: 8px;
      padding-top: 5px;
      border-top: 1px solid #e7e5e4;
      font-size: 8.5pt;
      color: #78716c;
      display: flex;
      justify-content: space-between;
    }
  </style>
</head>
<body>
  <div class="header">
    <div>
      <div class="brand-name">Gốm Sứ Nghệ Thuật Hữu Nhật</div>
      <div class="brand-sub">Hệ thống Giám định Tự động Hàng Hoàn Trả — gomsuhuunhat.io.vn</div>
    </div>
    <div class="report-title-wrap">
      <h1 class="report-title">Biên Bản Giám Định AI</h1>
      <div class="report-meta">Mã phiếu: <strong>${escapeHtml(returnCode)}</strong> • Xuất lúc: ${escapeHtml(exportedAt)}</div>
    </div>
  </div>

  <div class="section-title">1. Thông tin phiếu trả hàng & tác phẩm</div>
  <div class="info-grid">
    <div class="info-row">
      <span class="info-label">Khách hàng:</span>
      <span class="info-val">${escapeHtml(customerName)}${customerEmail ? ` (${escapeHtml(customerEmail)})` : ''}</span>
    </div>
    <div class="info-row">
      <span class="info-label">Mã đơn hàng:</span>
      <span class="info-val">${escapeHtml(orderCode)}</span>
    </div>
    <div class="info-row">
      <span class="info-label">Tác phẩm:</span>
      <span class="info-val">${escapeHtml(productName)}${itemValue != null ? ` — ${escapeHtml(formatCurrency(itemValue))}` : ''}</span>
    </div>
    <div class="info-row">
      <span class="info-label">Trạng thái:</span>
      <span class="info-val">${escapeHtml(statusLabel)}</span>
    </div>
    <div class="info-row">
      <span class="info-label">Lý do trả:</span>
      <span class="info-val">${escapeHtml(translateReturnReason(ticket?.reason))}</span>
    </div>
    <div class="info-row">
      <span class="info-label">Thời gian nộp:</span>
      <span class="info-val">${escapeHtml(submittedAt)}</span>
    </div>
    ${
      ticket?.customerNote
        ? `<div class="info-row info-full">
            <span class="info-label">Mô tả khách:</span>
            <span class="info-val" style="font-weight: 400; font-style: italic;">"${escapeHtml(ticket.customerNote)}"</span>
          </div>`
        : ''
    }
  </div>

  <div class="section-title">2. Tóm tắt kết quả giám định AI</div>
  <div class="kpi-grid">
    <div class="kpi-card">
      <div class="kpi-label">Kết luận AI</div>
      <div class="kpi-val ${hasDamage ? 'text-danger' : 'text-ok'}">${
        hasDamage ? 'Phát hiện hư hại' : 'Nguyên vẹn'
      }</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">Phân loại lỗi</div>
      <div class="kpi-val">${escapeHtml(defectTypeText)}</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">Số lỗi (sau lọc 3D)</div>
      <div class="kpi-val">${defects.length}</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">Tỷ lệ thiệt hại</div>
      <div class="kpi-val">${escapeHtml(damagePct)}</div>
    </div>
  </div>
  <div class="refund-bar">
    <div>
      <span>Mức tiền AI ước lượng hoàn trả: </span>
      <span class="refund-amount">${escapeHtml(estimatedRefund)}</span>
    </div>
    ${
      approvedRefund
        ? `<div><span>Số tiền đã duyệt hoàn: </span><strong class="text-ok">${escapeHtml(approvedRefund)}</strong></div>`
        : ''
    }
  </div>

  <div class="section-title">3. Danh sách khuyết tật ghi nhận</div>
  ${defectTableHtml}

  <div class="section-title">4. Ảnh minh chứng 4 góc kiểm định</div>
  <div class="photo-grid">
    ${photosHtml}
  </div>

  ${
    adminNote
      ? `<div class="note-box"><strong>Ghi chú xử lý của xưởng:</strong> ${escapeHtml(adminNote)}</div>`
      : ''
  }

  <div class="sign-grid">
    <div>
      <div class="sign-title">Đại diện Xưởng / Kiểm định viên</div>
      <div class="sign-sub">(Ký và ghi rõ họ tên)</div>
      <div class="sign-space"></div>
    </div>
    <div>
      <div class="sign-title">Xác nhận của Khách hàng</div>
      <div class="sign-sub">(Ký và ghi rõ họ tên)</div>
      <div class="sign-space"></div>
    </div>
  </div>

  <div class="footer">
    <span>Phiên giám định AI: ${escapeHtml(ai.captureSessionId || 'N/A')}</span>
    <span>Biên bản xuất từ hệ thống quản trị Gốm Sứ Nghệ Thuật Hữu Nhật</span>
  </div>
</body>
</html>`,
  };
};

const waitForIframeImages = (doc, timeoutMs = 5000) => {
  const imgs = Array.from(doc.querySelectorAll('img'));
  if (imgs.length === 0) return Promise.resolve();
  return new Promise((resolve) => {
    let settled = false;
    let remaining = imgs.length;
    const done = () => {
      if (settled) return;
      settled = true;
      resolve();
    };
    const timer = window.setTimeout(done, timeoutMs);
    const onOneDone = () => {
      remaining -= 1;
      if (remaining <= 0) {
        window.clearTimeout(timer);
        done();
      }
    };
    imgs.forEach((img) => {
      if (img.complete) {
        onOneDone();
      } else {
        img.addEventListener('load', onOneDone, { once: true });
        img.addEventListener('error', onOneDone, { once: true });
      }
    });
  });
};

export const printReturnAiReport = async (ticket, resolveImageUrl) => {
  if (!ticket?.aiInspection) return;

  // Mở tab mới đồng bộ ngay khi user click để tránh trình duyệt chặn popup
  const pdfWindow = window.open('', '_blank');
  if (pdfWindow) {
    pdfWindow.document.title = 'Đang tạo báo cáo PDF...';
    pdfWindow.document.body.innerHTML =
      '<div style="font-family:system-ui,sans-serif;padding:32px;color:#444;font-size:14px;">Đang tạo file báo cáo PDF, vui lòng chờ giây lát...</div>';
  }

  const { docTitle, html } = buildReportHtml(ticket, resolveImageUrl);
  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.left = '-10000px';
  iframe.style.top = '0';
  iframe.style.width = '794px';
  iframe.style.height = '1200px';
  iframe.style.border = '0';
  iframe.setAttribute('aria-hidden', 'true');
  document.body.appendChild(iframe);

  try {
    const iframeWin = iframe.contentWindow;
    const iframeDoc = iframe.contentDocument || iframeWin?.document;
    if (!iframeWin || !iframeDoc) {
      throw new Error('Không thể khởi tạo khung tạo báo cáo PDF.');
    }

    iframeDoc.open();
    iframeDoc.write(html);
    iframeDoc.close();

    await waitForIframeImages(iframeDoc, 6000);

    const targetEl = iframeDoc.body;
    const captureWidth = Math.max(targetEl.scrollWidth, 794);
    const canvas = await html2canvas(targetEl, {
      scale: 2,
      useCORS: true,
      allowTaint: false,
      backgroundColor: '#ffffff',
      logging: false,
      width: captureWidth,
      windowWidth: captureWidth,
    });

    const pdf = new jsPDF({ orientation: 'p', unit: 'mm', format: 'a4' });
    const pageWidth = pdf.internal.pageSize.getWidth();
    const pageHeight = pdf.internal.pageSize.getHeight();
    const imgData = canvas.toDataURL('image/jpeg', 0.92);

    let imgWidth = pageWidth;
    let imgHeight = (canvas.height * imgWidth) / canvas.width;

    // Nếu nội dung chỉ tràn nhẹ qua trang 2 (< 15%), thu nhẹ theo tỷ lệ để gọn 1 trang A4
    if (imgHeight > pageHeight && imgHeight <= pageHeight * 1.15) {
      const fitScale = pageHeight / imgHeight;
      imgHeight = pageHeight;
      imgWidth = pageWidth * fitScale;
    }

    const offsetX = (pageWidth - imgWidth) / 2;
    let heightLeft = imgHeight;
    let position = 0;
    pdf.addImage(imgData, 'JPEG', offsetX, position, imgWidth, imgHeight, undefined, 'FAST');
    heightLeft -= pageHeight;

    while (heightLeft > 8) {
      position -= pageHeight;
      pdf.addPage();
      pdf.addImage(imgData, 'JPEG', offsetX, position, imgWidth, imgHeight, undefined, 'FAST');
      heightLeft -= pageHeight;
    }

    const pdfBlob = pdf.output('blob');
    const pdfUrl = URL.createObjectURL(pdfBlob);

    if (pdfWindow && !pdfWindow.closed) {
      pdfWindow.location.href = pdfUrl;
    } else {
      const link = document.createElement('a');
      link.href = pdfUrl;
      link.download = `${docTitle}.pdf`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    }

    window.setTimeout(() => URL.revokeObjectURL(pdfUrl), 120000);
  } catch (error) {
    if (pdfWindow && !pdfWindow.closed) {
      pdfWindow.close();
    }
    throw error;
  } finally {
    if (iframe.parentNode) {
      iframe.parentNode.removeChild(iframe);
    }
  }
};
