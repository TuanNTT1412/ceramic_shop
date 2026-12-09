import React, { useState, useEffect, useMemo, useRef } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useAuth, useCart, useToast } from "../../context";
import { orderApi, paymentApi, userApi } from "../../api";
import {
  formatCurrency,
  formatPhoneNumber,
  validateVietnamesePhone,
} from "../../utils/format";
import { PAYMENT_METHOD, ROUTES } from "../../constants";

const CART_SELECTED_IDS_KEY = "cart_selected_ids";

const readStoredSelectedIds = () => {
  try {
    const raw = localStorage.getItem(CART_SELECTED_IDS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

export const CheckoutPage = () => {
  const { user, isAuthenticated } = useAuth();
  const {
    cartState,
    items: rawItems,
    isLoading: isCartLoading,
    hasLoaded,
    fetchCart,
  } = useCart();
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const checkoutAttempts = useRef(new Map());
  const checkoutAttemptKey = (ids) =>
    `cart_checkout_attempt:${user?.id || user?.userId || "current"}:${[...ids].sort().join(",")}`;

  function getCheckoutRequestId(ids) {
    const key = checkoutAttemptKey(ids);
    if (checkoutAttempts.current.has(key)) return checkoutAttempts.current.get(key);

    let prior;
    try { prior = sessionStorage.getItem(key); } catch { /* storage unavailable */ }
    const requestId = prior || globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    checkoutAttempts.current.set(key, requestId);
    try { sessionStorage.setItem(key, requestId); } catch { /* storage unavailable */ }
    return requestId;
  }

  function clearCheckoutRequestId(ids) {
    const key = checkoutAttemptKey(ids);
    checkoutAttempts.current.delete(key);
    try { sessionStorage.removeItem(key); } catch { /* storage unavailable */ }
  }

  // Danh sách sản phẩm thực tế trong giỏ (hỗ trợ cả rawItems lẫn cartState.items)
  const cartItemsList = rawItems || cartState?.items || [];

  // Danh sách ID các món được tick chọn từ CartPage (ưu tiên state, dự phòng localStorage khi F5)
  const [selectedIds] = useState(() => {
    const fromState = location.state?.selectedIds;
    if (Array.isArray(fromState) && fromState.length > 0) {
      return fromState;
    }
    return readStoredSelectedIds();
  });

  // Tiến trình đặt hàng (1: Thông tin giao nhận, 2: Thanh toán, 3: Thành công & Khởi nung)
  const [currentStep, setCurrentStep] = useState(1);

  // Phương thức nhận hàng: 'SHIPPING' (Giao tận nơi) hoặc 'PICKUP' (Nhận tại xưởng)
  const [deliveryType, setDeliveryType] = useState("SHIPPING");

  // Phương thức thanh toán: 'COD' (Khi nhận hàng) hoặc 'VNPAY' (Thanh toán trực tuyến)
  const [paymentMethod, setPaymentMethod] = useState(PAYMENT_METHOD.COD);
  const [vnpayInitError, setVnpayInitError] = useState("");
  const [isVnpayExpired, setIsVnpayExpired] = useState(false);
  const [isRetryingVnpay, setIsRetryingVnpay] = useState(false);

  // Thông tin người nhận
  const [receiverName, setReceiverName] = useState(user?.name || "");
  const [receiverPhone, setReceiverPhone] = useState(
    user?.phone ? formatPhoneNumber(user.phone) : "",
  );
  const [receiverEmail, setReceiverEmail] = useState(user?.email || "");

  // Sổ địa chỉ (đọc sẵn từ cache nếu có)
  const [savedAddresses, setSavedAddresses] = useState(() => {
    const cached = userApi.getCachedAddresses();
    return Array.isArray(cached?.data) ? cached.data : [];
  });
  const [selectedAddressId, setSelectedAddressId] = useState(() => {
    const cached = userApi.getCachedAddresses();
    const list = Array.isArray(cached?.data) ? cached.data : [];
    const defaultAddr = list.find((a) => a.isDefault) || list[0];
    return defaultAddr?.id || null;
  });
  const [deliveryAddress, setDeliveryAddress] = useState(() => {
    const cached = userApi.getCachedAddresses();
    const list = Array.isArray(cached?.data) ? cached.data : [];
    const defaultAddr = list.find((a) => a.isDefault) || list[0];
    return defaultAddr?.addressDetail || "";
  });
  const [isAddressModalOpen, setIsAddressModalOpen] = useState(false);
  const [isAddingAddressInModal, setIsAddingAddressInModal] = useState(false);
  const [newAddrName, setNewAddrName] = useState("");
  const [newAddrPhone, setNewAddrPhone] = useState("");
  const [newAddrDetail, setNewAddrDetail] = useState("");
  const [isSavingAddress, setIsSavingAddress] = useState(false);

  // Trạng thái xử lý tạo đơn
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [createdOrder, setCreatedOrder] = useState(null);

  // Tải sổ địa chỉ thực tế từ Backend nếu đã đăng nhập
  useEffect(() => {
    const loadUserAddresses = async () => {
      if (!isAuthenticated) return;
      try {
        const res = await userApi.getAddresses();
        if (res?.data && Array.isArray(res.data) && res.data.length > 0) {
          setSavedAddresses(res.data);
          const defaultAddr = res.data.find((a) => a.isDefault) || res.data[0];
          if (defaultAddr) {
            setSelectedAddressId(defaultAddr.id);
            setDeliveryAddress(defaultAddr.addressDetail);
            if (defaultAddr.receiverName)
              setReceiverName(defaultAddr.receiverName);
            if (defaultAddr.receiverPhone)
              setReceiverPhone(formatPhoneNumber(defaultAddr.receiverPhone));
          }
        }
      } catch (err) {
        console.warn("Dùng sổ địa chỉ mặc định dự phòng:", err?.message);
      }
    };

    loadUserAddresses();
  }, [isAuthenticated]);

  // Cập nhật khi user thay đổi thông tin profile (nếu chưa có giá trị từ sổ địa chỉ)
  useEffect(() => {
    if (user?.name) setReceiverName((prev) => prev || user.name);
    if (user?.email) setReceiverEmail((prev) => prev || user.email);
    if (user?.phone)
      setReceiverPhone((prev) => prev || formatPhoneNumber(user.phone));
  }, [user]);

  // Danh sách sản phẩm mua hàng (Chỉ lọc các món đã tick chọn từ giỏ hàng)
  const orderItems = useMemo(() => {
    if (
      !cartItemsList ||
      cartItemsList.length === 0 ||
      selectedIds.length === 0
    ) {
      return [];
    }
    const selectedSet = new Set(selectedIds);
    return cartItemsList
      .filter((item) => selectedSet.has(item.id) && item.isAvailable !== false)
      .map((item) => ({
        id: item.id,
        name:
          item.productName ||
          item.variant?.product?.name ||
          "Tác phẩm Gốm Sứ Nghệ Thuật Hữu Nhật",
        spec:
          item.variantName ||
          item.variant?.variantName ||
          "Men tro nung củi nhiệt cao",
        price: item.price || item.variant?.price || 0,
        quantity: item.quantity,
        image:
          item.primaryImage ||
          item.variant?.images?.find((img) => img.isPrimary)?.imageUrl ||
          item.variant?.images?.[0]?.imageUrl ||
          "/images/product-1.jpg",
      }));
  }, [cartItemsList, selectedIds]);

  // Nếu chưa chọn sản phẩm nào (hoặc các món đã chọn không còn hợp lệ sau khi tải giỏ), quay lại trang Giỏ hàng
  useEffect(() => {
    if (currentStep === 3) return;
    if (selectedIds.length === 0) {
      navigate(ROUTES.CART, { replace: true });
      return;
    }
    if (hasLoaded && !isCartLoading && orderItems.length === 0) {
      navigate(ROUTES.CART, { replace: true });
    }
  }, [
    currentStep,
    selectedIds.length,
    hasLoaded,
    isCartLoading,
    orderItems.length,
    navigate,
  ]);

  // Tính toán chi phí
  const subtotal = useMemo(() => {
    return orderItems.reduce(
      (sum, item) => sum + item.price * item.quantity,
      0,
    );
  }, [orderItems]);

  // Phí vận chuyển: 50.000₫ nếu SHIPPING (khớp backend order.service.js), 0₫ nếu PICKUP
  const shippingFee = deliveryType === "SHIPPING" ? 50000 : 0;
  const totalAmount = subtotal + shippingFee;

  const selectedAddress = useMemo(
    () => savedAddresses.find((a) => a.id === selectedAddressId) || null,
    [savedAddresses, selectedAddressId],
  );

  const effectiveReceiverName =
    deliveryType === "SHIPPING"
      ? selectedAddress?.receiverName || receiverName
      : receiverName;
  const effectiveReceiverPhone =
    deliveryType === "SHIPPING"
      ? selectedAddress?.receiverPhone || receiverPhone
      : receiverPhone;
  const effectiveDeliveryAddress =
    deliveryType === "SHIPPING"
      ? selectedAddress?.addressDetail || deliveryAddress
      : "";

  // Mở Modal Sổ địa chỉ
  const handleOpenAddressModal = (openNewForm = false) => {
    setIsAddingAddressInModal(openNewForm);
    if (openNewForm) {
      setNewAddrName(user?.name || "");
      setNewAddrPhone(user?.phone ? formatPhoneNumber(user.phone) : "");
      setNewAddrDetail("");
    }
    setIsAddressModalOpen(true);
  };

  // Chọn một địa chỉ từ Sổ địa chỉ
  const handleSelectAddress = (addr) => {
    setSelectedAddressId(addr.id);
    setDeliveryAddress(addr.addressDetail);
    if (addr.receiverName) setReceiverName(addr.receiverName);
    if (addr.receiverPhone)
      setReceiverPhone(formatPhoneNumber(addr.receiverPhone));
    setIsAddingAddressInModal(false);
    setIsAddressModalOpen(false);
    toast.success("Đã chọn địa chỉ nhận hàng!");
  };

  // Lưu địa chỉ mới từ Modal gọi trực tiếp API createUserAddress
  const handleSaveNewAddress = async (e) => {
    e.preventDefault();
    if (!newAddrName.trim() || newAddrName.trim().length < 2) {
      toast.warning("Tên người nhận phải có ít nhất 2 ký tự");
      return;
    }
    const {
      valid: isPhoneValid,
      phone: cleanPhone,
      error: phoneError,
    } = validateVietnamesePhone(newAddrPhone);
    if (!isPhoneValid) {
      toast.warning(phoneError);
      return;
    }
    if (!newAddrDetail.trim() || newAddrDetail.trim().length < 5) {
      toast.warning("Địa chỉ chi tiết phải có ít nhất 5 ký tự");
      return;
    }

    setIsSavingAddress(true);
    try {
      const res = await userApi.createAddress({
        receiverName: newAddrName.trim(),
        receiverPhone: cleanPhone,
        addressDetail: newAddrDetail.trim(),
        isDefault: savedAddresses.length === 0,
      });
      const created = res?.data;
      if (created) {
        setSavedAddresses((prev) => [created, ...prev]);
        setSelectedAddressId(created.id);
        setDeliveryAddress(created.addressDetail);
        setReceiverName(created.receiverName);
        setReceiverPhone(formatPhoneNumber(created.receiverPhone));
      }
      setIsAddingAddressInModal(false);
      setIsAddressModalOpen(false);
      toast.success("Đã thêm và chọn địa chỉ nhận hàng mới!");
    } catch (err) {
      toast.error(
        err?.response?.data?.message ||
          "Không thể lưu địa chỉ lúc này. Vui lòng thử lại.",
      );
    } finally {
      setIsSavingAddress(false);
    }
  };

  // Chuyển sang Bước 2: Phương thức thanh toán
  const handleProceedToStep2 = (e) => {
    e.preventDefault();

    if (deliveryType === "SHIPPING") {
      if (!selectedAddressId || !effectiveDeliveryAddress.trim()) {
        toast.warning("Vui lòng chọn hoặc thêm địa chỉ nhận hàng");
        return;
      }
    }

    if (!effectiveReceiverName.trim()) {
      toast.warning("Vui lòng nhập họ tên người nhận");
      return;
    }

    const { valid: isPhoneValid, error: phoneError } = validateVietnamesePhone(
      effectiveReceiverPhone,
    );
    if (!isPhoneValid) {
      toast.warning(phoneError);
      return;
    }

    setCurrentStep(2);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  // Xác nhận đặt hàng (Gọi Backend API `orderApi.createOrder`)
  const handleConfirmOrder = async () => {
    if (paymentMethod === PAYMENT_METHOD.VNPAY && !isAuthenticated) {
      toast.warning("Vui lòng đăng nhập để thanh toán qua VNPay.");
      return;
    }

    setIsSubmitting(true);
    setVnpayInitError("");
    setIsVnpayExpired(false);
    const {
      valid: isPhoneValid,
      phone: cleanPhone,
      error: phoneError,
    } = validateVietnamesePhone(effectiveReceiverPhone);
    if (!isPhoneValid) {
      setIsSubmitting(false);
      toast.warning(phoneError);
      return;
    }
    const orderedIds = orderItems.map((item) => item.id);
    const orderPayload = {
      receiverName: effectiveReceiverName.trim(),
      receiverPhone: cleanPhone,
      deliveryType: deliveryType, // 'SHIPPING' hoặc 'PICKUP'
      paymentMethod: paymentMethod, // 'COD' hoặc 'VNPAY'
      deliveryAddress:
        deliveryType === "SHIPPING" ? effectiveDeliveryAddress.trim() : null,
      cartItemIds: orderedIds,
    };

    try {
      if (isAuthenticated) {
        if (orderedIds.length === 0) {
          toast.warning(
            "Vui lòng chọn ít nhất một sản phẩm trong giỏ hàng trước khi đặt hàng.",
          );
          setIsSubmitting(false);
          navigate(ROUTES.CART, { replace: true });
          return;
        }

        const res = await orderApi.createOrder(orderPayload, getCheckoutRequestId(orderedIds));
        clearCheckoutRequestId(orderedIds);
        const createdRaw = res?.data?.order || res?.data || res;
        const orderData = {
          ...createdRaw,
          orderCode:
            createdRaw?.orderCode || `ORD-${Date.now().toString().slice(-6)}`,
          receiverName: createdRaw?.receiverName || receiverName.trim(),
          receiverPhone: createdRaw?.receiverPhone || cleanPhone,
          deliveryType: createdRaw?.deliveryType || deliveryType,
          paymentMethod: createdRaw?.paymentMethod || paymentMethod,
          paymentStatus: createdRaw?.paymentStatus || "UNPAID",
          deliveryAddress:
            createdRaw?.deliveryAddress ||
            (deliveryType === "SHIPPING" ? deliveryAddress.trim() : null),
          totalAmount: createdRaw?.totalAmount ?? totalAmount,
        };
        setCreatedOrder(orderData);
        try {
          const orderedSet = new Set(orderedIds);
          const remainingSelected = readStoredSelectedIds().filter(
            (id) => !orderedSet.has(id),
          );
          localStorage.setItem(
            CART_SELECTED_IDS_KEY,
            JSON.stringify(remainingSelected),
          );
        } catch {
          // Bỏ qua lỗi localStorage
        }
        if (fetchCart) await fetchCart();

        if (orderData.paymentMethod === PAYMENT_METHOD.VNPAY) {
          try {
            const payRes = await paymentApi.startVnpayCheckout(orderData.id);
            const checkoutUrl = payRes?.data?.checkoutUrl;
            if (!checkoutUrl) {
              throw new Error("Không nhận được liên kết thanh toán VNPay.");
            }
            if (payRes?.data?.reference) {
              sessionStorage.setItem(
                "vnpay_pending_order",
                JSON.stringify({
                  orderId: orderData.id,
                  reference: payRes.data.reference,
                }),
              );
            }
            window.location.assign(checkoutUrl);
            return;
          } catch (payErr) {
            const msg =
              payErr?.response?.data?.message ||
              payErr?.message ||
              "Chưa thể kết nối cổng thanh toán VNPay.";
            setVnpayInitError(msg);
            setCurrentStep(3);
            window.scrollTo({ top: 0, behavior: "smooth" });
            toast.warning("Đơn hàng đã được tạo nhưng chưa thể mở cổng VNPay.");
            return;
          }
        }
      } else {
        // Khách chưa đăng nhập: Giả lập thành công cho trải nghiệm mượt mà với COD
        setCreatedOrder({
          orderCode: `ORD-GM${Math.floor(1000 + Math.random() * 9000)}`,
          ...orderPayload,
          totalAmount,
        });
      }

      setCurrentStep(3);
      window.scrollTo({ top: 0, behavior: "smooth" });
      toast.success("Đặt tác phẩm gốm sứ nghệ thuật thành công!");
    } catch (err) {
      if ([400, 404, 409, 422].includes(err?.response?.status)) clearCheckoutRequestId(orderedIds);
      toast.error(
        err?.response?.data?.message ||
          "Có lỗi xảy ra khi tạo đơn hàng, vui lòng thử lại.",
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRetryVnpayCheckout = async () => {
    if (!createdOrder?.id || isRetryingVnpay) return;
    setIsRetryingVnpay(true);
    setVnpayInitError("");
    try {
      const payRes = await paymentApi.startVnpayCheckout(createdOrder.id);
      const checkoutUrl = payRes?.data?.checkoutUrl;
      if (!checkoutUrl) {
        throw new Error("Không nhận được liên kết thanh toán VNPay.");
      }
      if (payRes?.data?.reference) {
        sessionStorage.setItem(
          "vnpay_pending_order",
          JSON.stringify({
            orderId: createdOrder.id,
            reference: payRes.data.reference,
          }),
        );
      }
      window.location.assign(checkoutUrl);
    } catch (payErr) {
      const msg =
        payErr?.response?.data?.message ||
        payErr?.message ||
        "Chưa thể kết nối cổng thanh toán VNPay.";
      if (payErr?.response?.data?.code === "PAYMENT_EXPIRED") {
        setIsVnpayExpired(true);
      }
      setVnpayInitError(msg);
      toast.error(msg);
    } finally {
      setIsRetryingVnpay(false);
    }
  };

  // Nếu giỏ hàng đang được đồng bộ tải từ máy chủ, hiển thị trạng thái chuẩn bị mượt mà
  if (isCartLoading && currentStep !== 3) {
    return (
      <div className="w-full bg-background dark:bg-[var(--dark-bg-page)] font-body text-on-background min-h-[70vh] flex flex-col items-center justify-center py-20 px-4">
        <div className="w-10 h-10 border-3 border-primary/20 border-t-primary rounded-full animate-spin mb-4"></div>
        <p className="text-xs uppercase tracking-widest text-on-surface-variant dark:text-[#FAF3EA] font-medium">
          Đang chuẩn bị thông tin đơn hàng gốm sứ nghệ thuật...
        </p>
      </div>
    );
  }

  // Nếu giỏ hàng trống và không phải bước 3 (đã hoàn tất đặt hàng), chặn quy trình checkout
  if (currentStep !== 3 && cartItemsList.length === 0) {
    return (
      <div className="w-full bg-background dark:bg-[var(--dark-bg-page)] font-body text-on-background min-h-[70vh] flex items-center justify-center py-20 px-4">
        <div className="max-w-xl w-full p-8 sm:p-12 rounded-3xl bg-surface-container-low dark:bg-[var(--dark-bg-section-alt)] border border-outline-variant/30 dark:border-[var(--dark-border)] text-center shadow-sm space-y-6">
          <div className="w-20 h-20 rounded-full bg-primary/10 text-primary mx-auto flex items-center justify-center">
            <span className="material-symbols-outlined text-4xl">
              shopping_basket
            </span>
          </div>

          <div className="space-y-2">
            <span className="text-xs uppercase tracking-widest font-semibold text-primary font-label">
              Quy trình đặt đơn hàng
            </span>
            <h2 className="text-2xl sm:text-3xl font-headline font-bold text-on-surface dark:text-[#FAF3EA]">
              Giỏ hàng của quý khách đang trống
            </h2>
            <p className="text-sm text-on-surface-variant dark:text-[#FAF3EA] max-w-md mx-auto leading-relaxed">
              Quý khách chưa có tác phẩm gốm sứ nghệ thuật nào trong giỏ để thực
              hiện quy trình đặt đơn hàng. Vui lòng thưởng lãm và chọn tác phẩm
              yêu thích vào giỏ trước khi thanh toán.
            </p>
          </div>

          <div className="pt-4 flex flex-col sm:flex-row items-center justify-center gap-3">
            <Link
              to={ROUTES.COLLECTION}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-primary text-on-primary text-xs uppercase tracking-wider font-semibold hover:bg-primary/90 transition-all shadow-sm"
            >
              <span className="material-symbols-outlined text-sm">explore</span>
              <span>Khám phá Bộ Sưu Tập</span>
            </Link>
            <Link
              to={ROUTES.MY_ORDERS}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-surface-container-high dark:bg-[var(--dark-bg-card-elevated)] text-on-surface dark:text-[#FAF3EA] text-xs uppercase tracking-wider font-semibold hover:bg-surface-container-highest dark:hover:bg-[var(--dark-bg-card-elevated)] transition-all"
            >
              <span className="material-symbols-outlined text-sm">
                receipt_long
              </span>
              <span>Lịch sử đơn hàng</span>
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full bg-background dark:bg-[var(--dark-bg-page)] font-body text-on-background min-h-screen pb-20">
      {/* ========================================================= */}
      {/* 1. PROGRESS STEPPER (SAHARA WARM MINIMALIST HEADER) */}
      {/* ========================================================= */}
      <section className="w-full bg-surface-container-low/60 dark:bg-[var(--dark-bg-section-alt)] py-10 shadow-sm border-b border-outline-variant/30 dark:border-[var(--dark-border)]">
        <div className="max-w-6xl mx-auto px-6 lg:px-12">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 mb-8">
            <div>
              <span className="text-xs uppercase tracking-widest font-semibold text-primary font-label">
                Quy trình đặt đơn hàng
              </span>
              <h1 className="text-3xl lg:text-4xl font-headline font-bold text-on-surface dark:text-[#FAF3EA] tracking-tight mt-1">
                {currentStep === 3
                  ? createdOrder?.paymentMethod === PAYMENT_METHOD.VNPAY
                    ? "Chờ Thanh Toán VNPay"
                    : "Đặt Hàng Thành Công"
                  : "Đặt Đơn Hàng"}
              </h1>
            </div>
          </div>

          {/* 3-Step Indicator Bar */}
          <div className="relative flex items-center justify-between w-full max-w-3xl mx-auto pt-2 pb-1">
            {/* Connecting Track Background */}
            <div className="absolute left-6 right-6 top-5 h-[2px] bg-outline-variant/50 -z-0" />
            {/* Active Portion of Track */}
            <div
              className="absolute left-6 top-5 h-[2px] bg-primary -z-0 transition-all duration-500"
              style={{
                width:
                  currentStep === 1
                    ? "16%"
                    : currentStep === 2
                      ? "50%"
                      : "100%",
              }}
            />

            {/* Step 1 Indicator */}
            <div
              onClick={() => currentStep === 2 && setCurrentStep(1)}
              className={`flex flex-col items-center gap-2 relative z-10 transition-all ${
                currentStep === 2 ? "cursor-pointer" : ""
              }`}
            >
              <div
                className={`w-10 h-10 rounded-full flex items-center justify-center font-headline text-base font-bold shadow-sm transition-all ${
                  currentStep >= 1
                    ? "bg-primary text-on-primary shadow-primary/20"
                    : "bg-surface-container-high dark:bg-[var(--dark-bg-card-elevated)] text-secondary"
                }`}
              >
                {currentStep > 1 ? (
                  <span className="material-symbols-outlined text-[18px]">
                    done
                  </span>
                ) : (
                  "01"
                )}
              </div>
              <div className="text-center">
                <p
                  className={`text-xs sm:text-sm font-headline tracking-wide ${
                    currentStep === 1
                      ? "font-bold text-on-surface dark:text-[#FAF3EA]"
                      : "font-medium text-on-surface-variant dark:text-[#FAF3EA]"
                  }`}
                >
                  Thông Tin Giao Nhận
                </p>
                <span className="text-[11px] font-label text-primary font-semibold hidden sm:inline-block">
                  {currentStep === 1 ? "Đang thực hiện" : "Đã hoàn tất"}
                </span>
              </div>
            </div>

            {/* Step 2 Indicator */}
            <div className="flex flex-col items-center gap-2 relative z-10">
              <div
                className={`w-10 h-10 rounded-full flex items-center justify-center font-headline text-base font-semibold shadow-sm transition-all ${
                  currentStep >= 2
                    ? "bg-primary text-on-primary shadow-primary/20"
                    : "bg-surface-container-high dark:bg-[var(--dark-bg-card-elevated)] text-secondary"
                }`}
              >
                {currentStep > 2 ? (
                  <span className="material-symbols-outlined text-[18px]">
                    done
                  </span>
                ) : (
                  "02"
                )}
              </div>
              <div className="text-center">
                <p
                  className={`text-xs sm:text-sm font-headline ${
                    currentStep === 2
                      ? "font-bold text-on-surface dark:text-[#FAF3EA]"
                      : "font-medium text-secondary"
                  }`}
                >
                  Phương Thức Thanh Toán
                </p>
                <span className="text-[11px] font-label text-secondary hidden sm:inline-block">
                  {currentStep === 2
                    ? "Đang thực hiện"
                    : currentStep > 2
                      ? "Đã hoàn tất"
                      : "Chờ xác nhận"}
                </span>
              </div>
            </div>

            {/* Step 3 Indicator */}
            <div className="flex flex-col items-center gap-2 relative z-10">
              <div
                className={`w-10 h-10 rounded-full flex items-center justify-center font-headline text-base font-semibold shadow-sm transition-all ${
                  currentStep === 3
                    ? "bg-primary text-on-primary shadow-primary/20"
                    : "bg-surface-container-high dark:bg-[var(--dark-bg-card-elevated)] text-secondary"
                }`}
              >
                03
              </div>
              <div className="text-center">
                <p
                  className={`text-xs sm:text-sm font-headline ${
                    currentStep === 3
                      ? "font-bold text-on-surface dark:text-[#FAF3EA]"
                      : "font-medium text-secondary"
                  }`}
                >
                  Hoàn Tất Đặt Hàng
                </p>
                <span className="text-[11px] font-label text-secondary hidden sm:inline-block">
                  {currentStep === 3 ? "Hoàn tất" : "Xác nhận đơn"}
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ========================================================= */}
      {/* 2. NỘI DUNG CHÍNH (65% FORM TRÁI / 35% TÓM TẮT PHẢI) */}
      {/* ========================================================= */}
      <main className="max-w-6xl mx-auto w-full px-6 lg:px-12 py-12 lg:py-16">
        {/* NẾU LÀ BƯỚC 3: MÀN HÌNH HOÀN TẤT (COD) HOẶC CHỜ THANH TOÁN VNPAY */}
        {currentStep === 3 ? (
          <div className="max-w-2xl mx-auto bg-surface-container-low dark:bg-[var(--dark-bg-section-alt)] rounded-2xl p-8 sm:p-12 shadow-sm border border-outline-variant/40 dark:border-[var(--dark-border)] text-center flex flex-col items-center gap-6 animate-fadeIn">
            {createdOrder?.paymentMethod === PAYMENT_METHOD.VNPAY ? (
              <>
                <div className="w-20 h-20 rounded-full bg-amber-500/10 border-2 border-amber-600 flex items-center justify-center text-amber-700 dark:text-amber-400 shadow-md">
                  <span className="material-symbols-outlined text-4xl">
                    account_balance_wallet
                  </span>
                </div>

                <div className="flex flex-col gap-2">
                  <span className="text-xs uppercase tracking-widest font-semibold text-amber-700 dark:text-amber-400 font-label">
                    Đơn hàng đã được tạo • Chưa thanh toán
                  </span>
                  <h2 className="font-headline text-3xl sm:text-4xl font-bold text-on-surface dark:text-[#FAF3EA]">
                    Chờ Thanh Toán Qua VNPay
                  </h2>
                  <p className="text-sm text-on-surface-variant dark:text-[#FAF3EA] font-body max-w-md mx-auto leading-relaxed mt-1">
                    Đơn hàng của Quý khách đã được ghi nhận ở trạng thái chờ
                    thanh toán. Vui lòng tiếp tục thanh toán qua cổng VNPay
                    trong thời hạn hiệu lực hoặc mở mục{" "}
                    <strong>Đơn Hàng Của Tôi</strong> để thanh toán sau.
                  </p>
                </div>

                {vnpayInitError && (
                  <div className="w-full rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/50 p-4 text-left text-xs text-rose-800 dark:text-rose-200 flex items-start gap-2.5">
                    <span className="material-symbols-outlined text-[18px] shrink-0 mt-0.5">
                      error_outline
                    </span>
                    <span>{vnpayInitError}</span>
                  </div>
                )}
              </>
            ) : (
              <>
                <div className="w-20 h-20 rounded-full bg-primary/10 border-2 border-primary flex items-center justify-center text-primary shadow-md">
                  <span className="material-symbols-outlined text-4xl">
                    check_circle
                  </span>
                </div>

                <div className="flex flex-col gap-2">
                  <span className="text-xs uppercase tracking-widest font-semibold text-primary font-label">
                    Đặt hàng thành công
                  </span>
                  <h2 className="font-headline text-3xl sm:text-4xl font-bold text-on-surface dark:text-[#FAF3EA]">
                    Cảm Ơn Quý Khách Đã Đặt Hàng!
                  </h2>
                  <p className="text-sm text-on-surface-variant dark:text-[#FAF3EA] font-body max-w-md mx-auto leading-relaxed mt-1">
                    {(createdOrder?.deliveryType || deliveryType) === "PICKUP"
                      ? "Đơn hàng của Quý khách đã được Cửa Hàng Gốm Sứ Nghệ Thuật Hữu Nhật tiếp nhận. Chúng tôi sẽ chuẩn bị sẵn sản phẩm tại cửa hàng để quý khách ghé nhận."
                      : "Đơn hàng của Quý khách đã được Cửa Hàng Gốm Sứ Nghệ Thuật Hữu Nhật tiếp nhận. Chúng tôi sẽ liên hệ xác nhận và tiến hành đóng gói cẩn thận để gửi đến quý khách trong thời gian sớm nhất."}
                  </p>
                </div>
              </>
            )}

            {/* Chi tiết đơn hàng vừa tạo */}
            <div className="w-full bg-surface-container-lowest dark:bg-[var(--dark-bg-card)] rounded-xl p-5 border border-outline-variant/30 dark:border-[var(--dark-border)] flex flex-col gap-3 text-left">
              <div className="flex items-center justify-between pb-3 border-b border-outline-variant/20 dark:border-[var(--dark-border)]">
                <span className="text-xs text-on-surface-variant dark:text-[#FAF3EA] font-label">
                  Mã đơn hàng:
                </span>
                <span className="font-mono font-bold text-primary text-sm">
                  {createdOrder?.orderCode || "ORD-2025-0928"}
                </span>
              </div>
              <div className="flex items-center justify-between text-xs text-on-surface-variant dark:text-[#FAF3EA]">
                <span>Người nhận:</span>
                <span className="font-semibold text-on-surface dark:text-[#FAF3EA]">
                  {createdOrder?.receiverName || receiverName || "Quý khách"}
                  {createdOrder?.receiverPhone || receiverPhone
                    ? ` • ${formatPhoneNumber(createdOrder?.receiverPhone || receiverPhone)}`
                    : ""}
                </span>
              </div>
              <div className="flex items-center justify-between text-xs text-on-surface-variant dark:text-[#FAF3EA]">
                <span>Hình thức:</span>
                <span className="font-semibold text-on-surface dark:text-[#FAF3EA]">
                  {(createdOrder?.deliveryType || deliveryType) === "SHIPPING"
                    ? "Giao hàng tận nơi"
                    : "Nhận tại cửa hàng"}
                </span>
              </div>
              {(createdOrder?.deliveryAddress || deliveryAddress) && (
                <div className="flex items-start justify-between text-xs text-on-surface-variant dark:text-[#FAF3EA] gap-4">
                  <span className="shrink-0">Địa chỉ:</span>
                  <span className="text-right text-on-surface dark:text-[#FAF3EA] font-medium">
                    {createdOrder?.deliveryAddress || deliveryAddress}
                  </span>
                </div>
              )}
              <div className="flex items-center justify-between text-xs text-on-surface-variant dark:text-[#FAF3EA] pt-2 border-t border-outline-variant/20 dark:border-[var(--dark-border)]">
                <span>Phương thức thanh toán:</span>
                <span className="font-semibold text-primary">
                  {(createdOrder?.paymentMethod || paymentMethod) ===
                  PAYMENT_METHOD.VNPAY
                    ? "Thanh toán trực tuyến (VNPay)"
                    : "Thanh toán khi nhận gốm (COD)"}
                </span>
              </div>
              <div className="flex items-center justify-between text-sm font-semibold text-on-surface dark:text-[#FAF3EA] pt-1">
                <span>Tổng giá trị đơn:</span>
                <span className="font-headline text-lg font-bold text-primary">
                  {formatCurrency(createdOrder?.totalAmount ?? totalAmount)}
                </span>
              </div>
            </div>

            {/* CTA Buttons */}
            <div className="flex flex-col sm:flex-row items-center gap-4 w-full pt-2">
              {createdOrder?.paymentMethod === PAYMENT_METHOD.VNPAY &&
                createdOrder?.id &&
                !isVnpayExpired && (
                  <button
                    type="button"
                    disabled={isRetryingVnpay}
                    onClick={handleRetryVnpayCheckout}
                    className="w-full sm:flex-1 py-4 px-6 rounded-lg bg-primary hover:bg-[#a8531e] text-on-primary font-body text-sm font-semibold tracking-wide transition-all shadow-md hover:shadow-lg text-center flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                  >
                    <span className="material-symbols-outlined text-[18px]">
                      payments
                    </span>
                    <span>
                      {isRetryingVnpay
                        ? "ĐANG MỞ CỔNG VNPAY..."
                        : "TIẾP TỤC THANH TOÁN VNPAY"}
                    </span>
                  </button>
                )}
              <Link
                to={ROUTES.MY_ORDERS}
                className={`w-full sm:flex-1 py-4 px-6 rounded-lg font-body text-sm font-semibold tracking-wide transition-all text-center flex items-center justify-center gap-2 ${
                  createdOrder?.paymentMethod === PAYMENT_METHOD.VNPAY
                    ? "border border-outline-variant dark:border-[var(--dark-border)] bg-surface dark:bg-[var(--dark-bg-page)] text-on-surface dark:text-[#FAF3EA] hover:bg-surface-container"
                    : "bg-primary hover:bg-[#a8531e] text-on-primary shadow-md hover:shadow-lg"
                }`}
              >
                <span>XEM ĐƠN HÀNG CỦA TÔI</span>
                <span className="material-symbols-outlined text-lg">
                  arrow_forward
                </span>
              </Link>
              {createdOrder?.paymentMethod !== PAYMENT_METHOD.VNPAY && (
                <Link
                  to={ROUTES.COLLECTION}
                  className="w-full sm:flex-1 py-4 px-6 rounded-lg bg-surface-container-lowest dark:bg-[var(--dark-bg-card)] hover:bg-surface-container dark:hover:bg-[var(--dark-bg-card-hover)] text-on-surface dark:text-[#FAF3EA] font-body text-sm font-semibold tracking-wide border border-outline-variant dark:border-[var(--dark-border)] transition-all text-center flex items-center justify-center gap-2"
                >
                  <span>TIẾP TỤC XEM SẢN PHẨM</span>
                </Link>
              )}
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 xl:gap-10 items-start">
            {/* CỘT TRÁI: FORM ĐIỀU HƯỚNG GIAO HÀNG & THANH TOÁN (~60%) */}
            <section className="lg:col-span-7 xl:col-span-7 flex flex-col gap-10">
              {/* ========================================================= */}
              {/* BƯỚC 1: THÔNG TIN GIAO NHẬN */}
              {/* ========================================================= */}
              {currentStep === 1 && (
                <div className="flex flex-col gap-8 animate-fadeIn">
                  {/* Lựa chọn phương thức giao nhận (Delivery Type) */}
                  <div className="flex flex-col gap-4">
                    <label className="text-xs uppercase tracking-widest font-semibold text-secondary font-label">
                      Phương thức nhận tác phẩm
                    </label>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {/* Option 1: Giao tận nơi */}
                      <label
                        onClick={() => setDeliveryType("SHIPPING")}
                        className={`cursor-pointer relative flex flex-col p-5 rounded-xl shadow-sm transition-all hover:shadow-md border-l-4 ${
                          deliveryType === "SHIPPING"
                            ? "bg-surface-container-low dark:bg-[var(--dark-bg-section-alt)] border-primary"
                            : "bg-surface-container dark:bg-[var(--dark-bg-card)] border-transparent opacity-80"
                        }`}
                      >
                        <input
                          type="radio"
                          name="delivery_type"
                          value="SHIPPING"
                          checked={deliveryType === "SHIPPING"}
                          onChange={() => setDeliveryType("SHIPPING")}
                          className="sr-only"
                        />
                        <p className="font-headline font-bold text-lg text-on-surface dark:text-[#FAF3EA]">
                          Giao Tận Nơi
                        </p>
                        <p className="text-xs text-on-surface-variant dark:text-[#FAF3EA] font-body leading-relaxed mt-1">
                          Đóng gói xốp màng rơm tự nhiên, nẹp mây đa lớp. Đảm
                          bảo bảo hiểm bể vỡ gốm sứ.
                        </p>
                        <div className="mt-4 pt-3 flex items-center justify-between text-xs font-medium text-on-surface-variant dark:text-[#FAF3EA] border-t border-outline-variant/30 dark:border-[var(--dark-border)]">
                          <span>Thời gian: 1 - 7 ngày</span>
                          <span className="text-primary font-bold">
                            50.000₫
                          </span>
                        </div>
                      </label>

                      {/* Option 2: Nhận tại Cửa hàng */}
                      <label
                        onClick={() => {
                          setDeliveryType("PICKUP");
                          setPaymentMethod("COD");
                        }}
                        className={`cursor-pointer relative flex flex-col p-5 rounded-xl shadow-sm transition-all hover:shadow-md border-l-4 ${
                          deliveryType === "PICKUP"
                            ? "bg-surface-container-low dark:bg-[var(--dark-bg-section-alt)] border-primary"
                            : "bg-surface-container dark:bg-[var(--dark-bg-card)] border-transparent opacity-80"
                        }`}
                      >
                        <input
                          type="radio"
                          name="delivery_type"
                          value="PICKUP"
                          checked={deliveryType === "PICKUP"}
                          onChange={() => {
                            setDeliveryType("PICKUP");
                            setPaymentMethod("COD");
                          }}
                          className="sr-only"
                        />
                        <p className="font-headline font-bold text-lg text-on-surface dark:text-[#FAF3EA]">
                          Tại Cửa Hàng
                        </p>
                        <p className="text-xs text-on-surface-variant dark:text-[#FAF3EA] font-body leading-relaxed mt-1">
                          Ghé thăm showroom Hữu Nhật; trực tiếp ngắm nhìn chất
                          gốm và tự tay đón nhận tác phẩm.
                        </p>
                        <div className="mt-4 pt-3 flex items-center justify-between text-xs font-medium text-on-surface-variant dark:text-[#FAF3EA] border-t border-outline-variant/30 dark:border-[var(--dark-border)]">
                          <span>Nhận trong 24h</span>
                          <span className="text-secondary font-bold">
                            Miễn phí nhận tại cửa hàng
                          </span>
                        </div>
                      </label>
                    </div>
                  </div>

                  {/* Form chi tiết thông tin giao nhận */}
                  <form
                    onSubmit={handleProceedToStep2}
                    className="flex flex-col gap-8 bg-surface-container-low/70 dark:bg-[var(--dark-bg-section-alt)] p-6 sm:p-8 rounded-2xl shadow-sm border border-outline-variant/30 dark:border-[var(--dark-border)]"
                  >
                    {/* Thông tin người nhận */}
                    <div className="flex flex-col gap-5">
                      <div>
                        <h2 className="font-headline text-xl font-bold text-on-surface dark:text-[#FAF3EA] tracking-tight">
                          Thông Tin Người Nhận
                        </h2>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        {deliveryType === "PICKUP" && (
                          <>
                            {/* Họ và tên */}
                            <div className="flex flex-col gap-1.5 sm:col-span-2">
                              <label className="text-xs font-label uppercase tracking-wider text-on-surface-variant dark:text-[#FAF3EA] font-semibold">
                                Họ và tên người nhận{" "}
                                <span className="text-primary">*</span>
                              </label>
                              <div className="relative">
                                <span className="material-symbols-outlined absolute left-3.5 top-1/2 -translate-y-1/2 text-[18px] text-outline">
                                  person_outline
                                </span>
                                <input
                                  type="text"
                                  required
                                  value={receiverName}
                                  onChange={(e) =>
                                    setReceiverName(e.target.value)
                                  }
                                  placeholder="Nhập tên người tiếp nhận tác phẩm"
                                  className="w-full pl-11 pr-4 py-3 bg-surface-container-lowest dark:bg-[var(--dark-bg-card)] text-on-surface dark:text-[#FAF3EA] font-body text-sm rounded-lg focus:outline-none focus:ring-2 focus:ring-primary shadow-sm border border-outline-variant/30 dark:border-[var(--dark-border)]"
                                />
                              </div>
                            </div>

                            {/* Số điện thoại */}
                            <div className="flex flex-col gap-1.5">
                              <label className="text-xs font-label uppercase tracking-wider text-on-surface-variant dark:text-[#FAF3EA] font-semibold">
                                Số điện thoại{" "}
                                <span className="text-primary">*</span>
                              </label>
                              <div className="relative">
                                <span className="material-symbols-outlined absolute left-3.5 top-1/2 -translate-y-1/2 text-[18px] text-outline">
                                  phone_in_talk
                                </span>
                                <input
                                  type="tel"
                                  required
                                  value={receiverPhone}
                                  onChange={(e) =>
                                    setReceiverPhone(
                                      formatPhoneNumber(e.target.value),
                                    )
                                  }
                                  placeholder="Ví dụ: 0911.111.111"
                                  className="w-full pl-11 pr-4 py-3 bg-surface-container-lowest dark:bg-[var(--dark-bg-card)] text-on-surface dark:text-[#FAF3EA] font-body text-sm rounded-lg focus:outline-none focus:ring-2 focus:ring-primary shadow-sm border border-outline-variant/30 dark:border-[var(--dark-border)]"
                                />
                              </div>
                            </div>
                          </>
                        )}

                        {/* Email nhận thông báo đơn hàng (Read-only, luôn lấy từ tài khoản) */}
                        <div
                          className={`flex flex-col gap-1.5 ${
                            deliveryType === "SHIPPING" ? "sm:col-span-2" : ""
                          }`}
                        >
                          <label className="text-xs font-label uppercase tracking-wider text-on-surface-variant dark:text-[#FAF3EA] font-semibold">
                            Email nhận thông báo đơn hàng
                          </label>
                          <div className="relative">
                            <span className="material-symbols-outlined absolute left-3.5 top-1/2 -translate-y-1/2 text-[18px] text-outline">
                              mail_outline
                            </span>
                            <input
                              type="email"
                              readOnly
                              disabled
                              value={user?.email || receiverEmail || ""}
                              className="w-full pl-11 pr-4 py-3 bg-surface-container dark:bg-[var(--dark-bg-section-alt)] text-secondary dark:text-[#C6B5A7] font-body text-sm rounded-lg border border-outline-variant/30 dark:border-[var(--dark-border)] cursor-not-allowed select-none"
                            />
                          </div>
                          <p className="text-[11px] text-on-surface-variant dark:text-[#C6B5A7]">
                            Thông báo đơn hàng sẽ được gửi về email tài khoản
                            của bạn
                          </p>
                        </div>
                      </div>
                    </div>

                    {/* Section Divider Line with Soft Dot */}
                    <div className="flex items-center gap-4 py-1">
                      <div className="h-[1px] bg-outline-variant/60 flex-1" />
                      <span className="w-1.5 h-1.5 rounded-full bg-primary/40" />
                      <div className="h-[1px] bg-outline-variant/60 flex-1" />
                    </div>

                    {/* Địa chỉ giao hàng hoặc Thông tin nhận tại cửa hàng */}
                    {deliveryType === "SHIPPING" ? (
                      <div className="flex flex-col gap-5">
                        <div>
                          <h2 className="font-headline text-xl font-bold text-on-surface dark:text-[#FAF3EA] tracking-tight">
                            Địa Chỉ Nhận Hàng
                          </h2>
                        </div>

                        {selectedAddressId && effectiveDeliveryAddress ? (
                          <div className="bg-surface-container-lowest dark:bg-[var(--dark-bg-card)] p-5 rounded-xl border border-primary/40 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 shadow-sm">
                            <div className="flex items-start gap-3.5">
                              <div className="w-10 h-10 rounded-full bg-primary/10 flex items-center justify-center text-primary shrink-0 mt-0.5">
                                <span className="material-symbols-outlined text-[22px]">
                                  home_pin
                                </span>
                              </div>
                              <div className="flex flex-col gap-1">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="font-semibold text-sm text-on-surface dark:text-[#FAF3EA]">
                                    {effectiveReceiverName}
                                  </span>
                                  {effectiveReceiverPhone && (
                                    <span className="text-xs text-on-surface-variant dark:text-[#FAF3EA] font-mono">
                                      (
                                      {formatPhoneNumber(
                                        effectiveReceiverPhone,
                                      )}
                                      )
                                    </span>
                                  )}
                                  {selectedAddress?.isDefault && (
                                    <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-primary text-on-primary uppercase">
                                      Mặc định
                                    </span>
                                  )}
                                </div>
                                <p className="text-xs sm:text-sm text-on-surface dark:text-[#FAF3EA] leading-relaxed">
                                  {effectiveDeliveryAddress}
                                </p>
                              </div>
                            </div>

                            <div className="flex items-center gap-2 self-end sm:self-auto shrink-0">
                              <button
                                type="button"
                                onClick={() => handleOpenAddressModal(false)}
                                className="px-3.5 py-2 rounded-lg bg-surface-container dark:bg-[var(--dark-bg-card)] hover:bg-surface-container-high dark:hover:bg-[var(--dark-bg-card-hover)] text-on-surface dark:text-[#FAF3EA] text-xs font-semibold transition-colors cursor-pointer flex items-center gap-1"
                              >
                                <span className="material-symbols-outlined text-[15px]">
                                  swap_horiz
                                </span>
                                Thay đổi
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="bg-surface-container-lowest dark:bg-[var(--dark-bg-card)] p-5 rounded-xl border border-dashed border-outline-variant/60 dark:border-[var(--dark-border)] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                            <div className="flex items-start gap-3">
                              <span className="material-symbols-outlined text-[22px] text-primary mt-0.5">
                                add_location_alt
                              </span>
                              <div>
                                <p className="text-sm font-semibold text-on-surface dark:text-[#FAF3EA]">
                                  Chưa có địa chỉ nhận hàng
                                </p>
                                <p className="text-xs text-on-surface-variant dark:text-[#C6B5A7] mt-0.5">
                                  Vui lòng thêm hoặc chọn địa chỉ từ sổ địa chỉ
                                  của bạn.
                                </p>
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                handleOpenAddressModal(
                                  savedAddresses.length === 0,
                                )
                              }
                              className="px-4 py-2.5 rounded-lg bg-primary hover:bg-[#a8531e] text-on-primary text-xs font-semibold transition-colors cursor-pointer shrink-0"
                            >
                              {savedAddresses.length === 0
                                ? "+ Thêm địa chỉ nhận hàng"
                                : "Chọn địa chỉ nhận hàng"}
                            </button>
                          </div>
                        )}
                      </div>
                    ) : (
                      /* Thông tin khi nhận tại cửa hàng */
                      <div className="flex flex-col gap-4">
                        <div>
                          <h2 className="font-headline text-xl font-bold text-on-surface dark:text-[#FAF3EA] tracking-tight">
                            Địa Điểm Nhận Hàng Trực Tiếp
                          </h2>
                        </div>
                        <div className="bg-surface-container-lowest dark:bg-[var(--dark-bg-card)] p-5 rounded-xl border border-outline-variant/40 dark:border-[var(--dark-border)] flex items-start gap-3.5">
                          <div className="w-10 h-10 rounded-full bg-primary/10 flex items-center justify-center text-primary shrink-0 mt-0.5">
                            <span className="material-symbols-outlined text-[22px]">
                              store
                            </span>
                          </div>
                          <div className="flex flex-col gap-1">
                            <h4 className="font-headline text-base font-bold text-on-surface dark:text-[#FAF3EA]">
                              Xưởng Gốm Sứ Nghệ Thuật Hữu Nhật
                            </h4>
                            <p className="text-xs text-on-surface-variant dark:text-[#FAF3EA] leading-relaxed">
                              Đào Xá, Phú Thọ, Việt Nam
                            </p>
                            <div className="flex items-center gap-4 text-xs text-primary font-medium mt-1 flex-wrap">
                              <span>Hotline: 09874.555.46</span>
                              <span>•</span>
                              <span>Giờ mở cửa: 08:30 – 18:00 hàng ngày</span>
                            </div>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Nút Tiếp Tục Đến Bước 2 */}
                    <div className="pt-4">
                      <button
                        type="submit"
                        className="w-full group bg-primary hover:bg-[#a8531e] text-on-primary py-4 px-8 rounded-lg shadow-md hover:shadow-lg transition-all flex items-center justify-center gap-3 font-body font-semibold tracking-wide text-sm sm:text-base cursor-pointer active:scale-[0.99]"
                      >
                        <span>CHỌN PHƯƠNG THỨC THANH TOÁN</span>
                        <span className="material-symbols-outlined text-lg group-hover:translate-x-1 transition-transform">
                          arrow_forward
                        </span>
                      </button>
                    </div>
                  </form>
                </div>
              )}

              {/* ========================================================= */}
              {/* BƯỚC 2: PHƯƠNG THỨC THANH TOÁN */}
              {/* ========================================================= */}
              {currentStep === 2 && (
                <div className="flex flex-col gap-8 animate-fadeIn">
                  {/* Review Snapshot of Step 1: Thông tin giao nhận đã chọn */}
                  <div className="bg-surface-container-low dark:bg-[var(--dark-bg-section-alt)] rounded-xl p-6 lg:p-7 shadow-sm border border-outline-variant/40 dark:border-[var(--dark-border)]">
                    <div className="flex items-center justify-between pb-3 border-b border-outline-variant/50 dark:border-[var(--dark-border)] mb-4">
                      <div>
                        <h3 className="font-headline text-lg font-bold text-on-surface dark:text-[#FAF3EA]">
                          Thông Tin Giao Nhận Đã Chọn
                        </h3>
                      </div>
                      <button
                        type="button"
                        onClick={() => setCurrentStep(1)}
                        className="text-xs text-primary hover:text-[#a8531e] font-medium flex items-center gap-1 group py-1 px-2.5 rounded bg-surface dark:bg-[var(--dark-bg-page)] border border-primary/20 hover:border-primary transition-all cursor-pointer"
                      >
                        <span className="material-symbols-outlined text-sm group-hover:scale-110 transition-transform">
                          edit
                        </span>
                        <span>Chỉnh sửa</span>
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                      {/* Người nhận & Liên hệ */}
                      <div className="bg-surface dark:bg-[var(--dark-bg-page)] p-3.5 rounded-lg border border-outline-variant/30 dark:border-[var(--dark-border)] flex flex-col gap-1">
                        <span className="text-[10px] uppercase tracking-wider text-on-surface-variant dark:text-[#FAF3EA] font-semibold">
                          Người nhận &amp; Liên hệ
                        </span>
                        <span className="font-bold text-on-surface dark:text-[#FAF3EA] text-sm">
                          {effectiveReceiverName}
                        </span>
                        <span className="font-mono text-primary font-medium tracking-wide">
                          {formatPhoneNumber(effectiveReceiverPhone)}
                        </span>
                      </div>

                      {/* Hình thức vận chuyển */}
                      <div className="bg-surface dark:bg-[var(--dark-bg-page)] p-3.5 rounded-lg border border-outline-variant/30 dark:border-[var(--dark-border)] flex flex-col gap-1">
                        <span className="text-[10px] uppercase tracking-wider text-on-surface-variant dark:text-[#FAF3EA] font-semibold">
                          Hình thức nhận gốm
                        </span>
                        <div className="flex items-center gap-1.5 mt-0.5">
                          <span className="px-2 py-0.5 rounded-full bg-primary/10 text-primary font-semibold text-[11px]">
                            {deliveryType === "SHIPPING"
                              ? "Giao tận nơi"
                              : "Tại Cửa Hàng"}
                          </span>
                          <span className="text-on-surface-variant dark:text-[#FAF3EA] text-[11px]">
                            {deliveryType === "SHIPPING"
                              ? "• 1 - 7 ngày"
                              : "• Nhận trong 24h"}
                          </span>
                        </div>
                        <span className="text-[11px] text-secondary mt-0.5">
                          {deliveryType === "SHIPPING"
                            ? "Đóng bọc rơm khô bảo hiểm"
                            : "Trực tiếp kiểm tra và đón nhận tác phẩm"}
                        </span>
                      </div>
                    </div>

                    {/* Địa chỉ nhận */}
                    <div className="mt-3 bg-surface dark:bg-[var(--dark-bg-page)] p-3.5 rounded-lg border border-outline-variant/30 dark:border-[var(--dark-border)]">
                      <span className="text-[10px] uppercase tracking-wider text-on-surface-variant dark:text-[#FAF3EA] font-semibold block mb-1">
                        {deliveryType === "SHIPPING"
                          ? "Địa chỉ nhận tác phẩm"
                          : "Địa điểm nhận gốm"}
                      </span>
                      <p className="font-medium text-on-surface dark:text-[#FAF3EA] text-xs leading-relaxed">
                        {deliveryType === "SHIPPING"
                          ? effectiveDeliveryAddress
                          : "Xưởng Gốm Sứ Nghệ Thuật Hữu Nhật: Đào Xá, Phú Thọ, Việt Nam (08:30 – 18:00)"}
                      </p>
                    </div>
                  </div>

                  {/* Payment Methods Selection Section */}
                  <div className="bg-surface-container-low dark:bg-[var(--dark-bg-section-alt)] rounded-xl p-6 lg:p-8 shadow-sm flex flex-col gap-5 border border-outline-variant/40 dark:border-[var(--dark-border)]">
                    <div className="flex items-center justify-between pb-3 border-b border-outline-variant/50 dark:border-[var(--dark-border)]">
                      <div className="flex items-center gap-3">
                        <span className="w-2 h-2 rounded-full bg-primary" />
                        <h2 className="font-headline text-2xl font-bold text-on-surface dark:text-[#FAF3EA]">
                          Chọn Phương Thức Thanh Toán
                        </h2>
                      </div>
                    </div>

                    {/* Danh sách 2 phương thức thanh toán */}
                    <div className="flex flex-col gap-4">
                      {/* Option 1: Thanh toán trực tuyến VNPay */}
                      <label
                        onClick={() => setPaymentMethod(PAYMENT_METHOD.VNPAY)}
                        className={`p-5 rounded-xl bg-surface dark:bg-[var(--dark-bg-page)] border transition-all cursor-pointer flex flex-col gap-3 ${
                          paymentMethod === PAYMENT_METHOD.VNPAY
                            ? "border-2 border-primary shadow-sm bg-surface-container-lowest dark:bg-[var(--dark-bg-card)]"
                            : "border-outline-variant/60 dark:border-[var(--dark-border)] hover:border-primary/50"
                        }`}
                      >
                        <div className="flex items-start justify-between">
                          <div className="flex items-start gap-3.5">
                            <input
                              type="radio"
                              name="payment_method"
                              value={PAYMENT_METHOD.VNPAY}
                              checked={paymentMethod === PAYMENT_METHOD.VNPAY}
                              onChange={() =>
                                setPaymentMethod(PAYMENT_METHOD.VNPAY)
                              }
                              className="mt-1 text-primary focus:ring-primary h-4 w-4 shrink-0 accent-primary cursor-pointer"
                            />
                            <div>
                              <div className="flex items-center gap-2.5 flex-wrap">
                                <span className="font-headline text-lg font-bold text-on-surface dark:text-[#FAF3EA]">
                                  Thanh toán trực tuyến qua VNPay
                                </span>
                                <span className="bg-emerald-100 text-emerald-800 text-[10px] uppercase font-bold px-2 py-0.5 rounded tracking-wider">
                                  Cổng VNPay
                                </span>
                              </div>
                              <p className="text-xs text-on-surface-variant dark:text-[#FAF3EA] font-body leading-relaxed mt-1">
                                Hỗ trợ thẻ ATM nội địa, tài khoản ngân hàng, thẻ
                                quốc tế và ứng dụng VNPay-QR. Quý khách sẽ được
                                chuyển sang cổng VNPay để hoàn tất thanh toán.
                              </p>
                            </div>
                          </div>
                          <span className="material-symbols-outlined text-primary text-2xl shrink-0">
                            account_balance
                          </span>
                        </div>

                        {paymentMethod === PAYMENT_METHOD.VNPAY && (
                          <div className="mt-1 pt-3 border-t border-outline-variant/30 dark:border-[var(--dark-border)] flex items-center gap-3 text-xs text-on-surface-variant dark:text-[#FAF3EA] bg-surface-container-low/60 dark:bg-[var(--dark-bg-section-alt)] p-3 rounded-lg">
                            <span className="material-symbols-outlined text-primary text-[18px] shrink-0">
                              info
                            </span>
                            <span>
                              Sau khi bấm xác nhận đặt hàng, hệ thống sẽ chuyển
                              hướng sang trang thanh toán VNPay (thời hạn thanh
                              toán 30 phút).
                            </span>
                          </div>
                        )}
                      </label>

                      {/* Option 2: COD - Thanh toán tiền mặt */}
                      <label
                        onClick={() => setPaymentMethod("COD")}
                        className={`p-5 rounded-xl bg-surface dark:bg-[var(--dark-bg-page)] border transition-all cursor-pointer flex items-start justify-between ${
                          paymentMethod === "COD"
                            ? "border-2 border-primary shadow-sm bg-surface-container-lowest dark:bg-[var(--dark-bg-card)]"
                            : "border-outline-variant/60 dark:border-[var(--dark-border)] hover:border-primary/50"
                        }`}
                      >
                        <div className="flex items-start gap-3.5">
                          <input
                            type="radio"
                            name="payment_method"
                            value="COD"
                            checked={paymentMethod === "COD"}
                            onChange={() => setPaymentMethod("COD")}
                            className="mt-1 text-primary focus:ring-primary h-4 w-4 shrink-0 accent-primary cursor-pointer"
                          />
                          <div>
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-headline text-lg font-bold text-on-surface dark:text-[#FAF3EA]">
                                {deliveryType === "SHIPPING"
                                  ? "Thanh toán khi nhận gốm (COD / Tiền mặt)"
                                  : "Thanh toán trực tiếp tại quầy cửa hàng"}
                              </span>
                              <span className="bg-surface-container dark:bg-[var(--dark-bg-card)] text-on-surface-variant dark:text-[#FAF3EA] text-[10px] uppercase font-semibold px-2 py-0.5 rounded tracking-wider">
                                Tiền mặt
                              </span>
                            </div>
                            <p className="text-xs text-on-surface-variant dark:text-[#FAF3EA] font-body leading-relaxed mt-1">
                              {deliveryType === "SHIPPING"
                                ? "Kiểm tra tác phẩm kỹ lưỡng trước khi thanh toán tiền mặt trực tiếp cho nhân viên vận chuyển."
                                : "Thanh toán tiền mặt hoặc quẹt thẻ trực tiếp tại quầy thu ngân khi tới nhận gốm tại cửa hàng."}
                            </p>
                          </div>
                        </div>
                        <span className="material-symbols-outlined text-secondary text-2xl shrink-0">
                          payments
                        </span>
                      </label>
                    </div>
                  </div>

                  {/* Nút thao tác hoàn tất đơn */}
                  <div className="flex flex-col sm:flex-row items-center justify-between gap-4 pt-2">
                    <button
                      type="button"
                      onClick={() => setCurrentStep(1)}
                      className="w-full sm:w-auto px-6 py-4 rounded-lg border border-outline dark:border-[var(--dark-border)] text-on-surface dark:text-[#FAF3EA] hover:bg-surface-container dark:hover:bg-[var(--dark-bg-card-hover)] transition-colors font-body text-sm sm:text-base font-semibold tracking-wide flex items-center justify-center gap-2 group cursor-pointer"
                    >
                      <span className="material-symbols-outlined text-lg group-hover:-translate-x-1 transition-transform">
                        arrow_back
                      </span>
                      <span>QUAY LẠI</span>
                    </button>
                    <button
                      type="button"
                      disabled={isSubmitting}
                      onClick={handleConfirmOrder}
                      className="w-full sm:w-auto flex-1 py-4 px-8 rounded-lg bg-primary hover:bg-[#a8531e] active:scale-[0.99] text-on-primary font-body text-sm sm:text-base font-semibold tracking-wide shadow-md hover:shadow-lg transition-all flex items-center justify-center gap-3 group cursor-pointer disabled:opacity-50"
                    >
                      <span>
                        {isSubmitting
                          ? "ĐANG XỬ LÝ ĐẶT HÀNG..."
                          : "XÁC NHẬN ĐẶT HÀNG"}
                      </span>
                    </button>
                  </div>
                </div>
              )}
            </section>

            {/* CỘT PHẢI: TÓM TẮT ĐƠN HÀNG (STICKY SIDEBAR ~ 40%) */}
            <aside className="lg:col-span-5 xl:col-span-5 flex flex-col gap-6 sticky top-24">
              <div className="bg-surface-container-low dark:bg-[var(--dark-bg-section-alt)] rounded-2xl p-6 lg:p-7 shadow-sm flex flex-col gap-6 border border-outline-variant/30 dark:border-[var(--dark-border)]">
                {/* Title & Order Meta */}
                <div className="flex items-center justify-between pb-4 border-b border-outline-variant/30 dark:border-[var(--dark-border)]">
                  <div>
                    <span className="text-[10px] tracking-widest font-label uppercase text-secondary font-semibold">
                      Tóm tắt đơn hàng
                    </span>
                    <h3 className="font-headline font-bold text-2xl text-on-surface dark:text-[#FAF3EA] tracking-tight">
                      Đơn Hàng Của Bạn
                    </h3>
                  </div>
                </div>

                {/* Danh sách các tác phẩm */}
                <div className="flex flex-col gap-3.5 max-h-[380px] overflow-y-auto pr-1">
                  {orderItems.map((item, idx) => (
                    <div
                      key={item.id || idx}
                      className="flex items-center gap-3.5 bg-surface-container-lowest/80 dark:bg-[var(--dark-bg-card)] p-3 rounded-xl shadow-sm border border-outline-variant/20 dark:border-[var(--dark-border)]"
                    >
                      <div className="w-16 h-16 rounded-lg overflow-hidden shrink-0 bg-surface-container dark:bg-[var(--dark-bg-card)]">
                        <img
                          alt={item.name}
                          src={item.image}
                          className="w-full h-full object-cover"
                        />
                      </div>
                      <div className="flex flex-col min-w-0 flex-1">
                        <h4 className="font-headline font-bold text-sm text-on-surface dark:text-[#FAF3EA] truncate">
                          {item.name}
                        </h4>
                        <p className="text-[11px] font-label text-secondary mt-0.5 truncate">
                          {item.spec}
                        </p>
                        <div className="flex items-center justify-between mt-1">
                          <span className="text-xs font-semibold text-primary font-body">
                            {formatCurrency(item.price)}
                          </span>
                          <span className="text-[11px] text-on-surface-variant dark:text-[#FAF3EA] font-label">
                            SL:{" "}
                            {item.quantity < 10
                              ? `0${item.quantity}`
                              : item.quantity}
                          </span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Bảng tính chi phí */}
                <div className="flex flex-col gap-2.5 pt-2 border-t border-outline-variant/30 dark:border-[var(--dark-border)]">
                  <div className="flex items-center justify-between text-xs text-on-surface-variant dark:text-[#FAF3EA] font-body">
                    <span>Tạm tính</span>
                    <span className="font-medium text-on-surface dark:text-[#FAF3EA]">
                      {formatCurrency(subtotal)}
                    </span>
                  </div>

                  <div className="flex items-center justify-between text-xs text-on-surface-variant dark:text-[#FAF3EA] font-body">
                    <span>Phí vận chuyển</span>
                    <span
                      className={`font-semibold ${
                        shippingFee === 0 ? "text-secondary" : "text-primary"
                      }`}
                    >
                      {shippingFee === 0
                        ? "0₫ (Miễn phí)"
                        : formatCurrency(shippingFee)}
                    </span>
                  </div>

                  <div className="h-[1px] bg-outline-variant/50 my-2" />

                  <div className="flex items-baseline justify-between pt-1">
                    <div>
                      <span className="text-xs font-label uppercase text-secondary font-semibold block">
                        Tổng thanh toán dự kiến
                      </span>
                    </div>
                    <div className="text-right">
                      <span className="font-headline font-bold text-2xl lg:text-3xl text-primary">
                        {formatCurrency(totalAmount)}
                      </span>
                      <span className="text-[10px] text-secondary uppercase font-label block">
                        VNĐ
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </aside>
          </div>
        )}
      </main>

      {/* ========================================================= */}
      {/* MODAL CHỌN / THÊM ĐỊA CHỈ TỪ SỔ ĐỊA CHỈ */}
      {/* ========================================================= */}
      {isAddressModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm animate-fadeIn"
          onClick={() => {
            setIsAddingAddressInModal(false);
            setIsAddressModalOpen(false);
          }}
        >
          <div
            className="relative w-full max-w-lg bg-surface-container-lowest dark:bg-[var(--dark-bg-card)] rounded-2xl shadow-xl p-6 sm:p-7 flex flex-col gap-5 border border-outline-variant/40 dark:border-[var(--dark-border)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-outline-variant/30 dark:border-[var(--dark-border)]">
              <div className="flex flex-col">
                <span className="text-xs uppercase font-label font-bold text-primary tracking-wider">
                  Sổ Địa Chỉ Của Tôi
                </span>
                <h3 className="font-headline text-xl font-bold text-on-surface dark:text-[#FAF3EA]">
                  {isAddingAddressInModal
                    ? "Thêm Địa Chỉ Mới"
                    : "Chọn Địa Chỉ Giao Hàng"}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  setIsAddingAddressInModal(false);
                  setIsAddressModalOpen(false);
                }}
                className="p-1.5 rounded-full text-secondary hover:text-on-surface dark:hover:text-[#FAF3EA] hover:bg-surface-container dark:hover:bg-[var(--dark-bg-card-hover)] transition-colors cursor-pointer"
              >
                <span className="material-symbols-outlined text-[20px]">
                  close
                </span>
              </button>
            </div>

            {isAddingAddressInModal ? (
              <form
                onSubmit={handleSaveNewAddress}
                className="flex flex-col gap-4"
              >
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-label uppercase tracking-wider text-on-surface-variant dark:text-[#FAF3EA] font-semibold">
                    Họ và tên người nhận <span className="text-primary">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={newAddrName}
                    onChange={(e) => setNewAddrName(e.target.value)}
                    placeholder="Nhập họ tên người nhận"
                    className="w-full px-3.5 py-2.5 bg-surface dark:bg-[var(--dark-bg-page)] text-on-surface dark:text-[#FAF3EA] font-body text-sm rounded-lg focus:outline-none focus:ring-2 focus:ring-primary border border-outline-variant/40 dark:border-[var(--dark-border)]"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-label uppercase tracking-wider text-on-surface-variant dark:text-[#FAF3EA] font-semibold">
                    Số điện thoại <span className="text-primary">*</span>
                  </label>
                  <input
                    type="tel"
                    required
                    value={newAddrPhone}
                    onChange={(e) =>
                      setNewAddrPhone(formatPhoneNumber(e.target.value))
                    }
                    placeholder="Ví dụ: 0911.111.111"
                    className="w-full px-3.5 py-2.5 bg-surface dark:bg-[var(--dark-bg-page)] text-on-surface dark:text-[#FAF3EA] font-body text-sm rounded-lg focus:outline-none focus:ring-2 focus:ring-primary border border-outline-variant/40 dark:border-[var(--dark-border)]"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-label uppercase tracking-wider text-on-surface-variant dark:text-[#FAF3EA] font-semibold">
                    Địa chỉ chi tiết <span className="text-primary">*</span>
                  </label>
                  <textarea
                    required
                    rows={3}
                    value={newAddrDetail}
                    onChange={(e) => setNewAddrDetail(e.target.value)}
                    placeholder="Số nhà, tên đường, phường/xã, quận/huyện, tỉnh/thành phố..."
                    className="w-full px-3.5 py-2.5 bg-surface dark:bg-[var(--dark-bg-page)] text-on-surface dark:text-[#FAF3EA] font-body text-sm rounded-lg focus:outline-none focus:ring-2 focus:ring-primary border border-outline-variant/40 dark:border-[var(--dark-border)] resize-none"
                  />
                </div>
                <div className="flex items-center justify-end gap-2.5 pt-2">
                  {savedAddresses.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setIsAddingAddressInModal(false)}
                      className="px-4 py-2 rounded-lg border border-outline-variant dark:border-[var(--dark-border)] text-xs font-semibold text-on-surface dark:text-[#FAF3EA] hover:bg-surface-container dark:hover:bg-[var(--dark-bg-card-hover)] cursor-pointer"
                    >
                      Quay lại
                    </button>
                  )}
                  <button
                    type="submit"
                    disabled={isSavingAddress}
                    className="px-5 py-2 rounded-lg bg-primary hover:bg-[#a8531e] text-on-primary text-xs font-semibold transition-colors cursor-pointer disabled:opacity-60"
                  >
                    {isSavingAddress ? "Đang lưu..." : "Lưu địa chỉ"}
                  </button>
                </div>
              </form>
            ) : (
              <>
                <div className="flex flex-col gap-3 max-h-80 overflow-y-auto pr-1">
                  {savedAddresses.length === 0 ? (
                    <div className="p-8 text-center space-y-2 bg-surface dark:bg-[var(--dark-bg-page)] rounded-xl border border-outline-variant/30 dark:border-[var(--dark-border)]">
                      <span className="material-symbols-outlined text-3xl text-secondary">
                        location_off
                      </span>
                      <p className="text-sm font-semibold text-on-surface dark:text-[#FAF3EA]">
                        Chưa có địa chỉ trong sổ
                      </p>
                      <p className="text-xs text-on-surface-variant dark:text-[#FAF3EA]">
                        Bấm "+ Thêm địa chỉ mới" bên dưới để lưu địa chỉ nhận
                        hàng.
                      </p>
                    </div>
                  ) : (
                    savedAddresses.map((addr) => (
                      <div
                        key={addr.id}
                        onClick={() => handleSelectAddress(addr)}
                        className={`p-4 rounded-xl border transition-all cursor-pointer flex flex-col gap-1.5 ${
                          selectedAddressId === addr.id
                            ? "border-primary bg-primary/5 shadow-sm"
                            : "border-outline-variant/40 dark:border-[var(--dark-border)] hover:border-primary/50 bg-surface dark:bg-[var(--dark-bg-page)]"
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-sm text-on-surface dark:text-[#FAF3EA]">
                              {addr.receiverName}
                            </span>
                            <span className="text-xs text-on-surface-variant dark:text-[#FAF3EA] font-mono">
                              {formatPhoneNumber(addr.receiverPhone)}
                            </span>
                          </div>
                          {addr.isDefault && (
                            <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-primary text-on-primary uppercase">
                              Mặc định
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-on-surface-variant dark:text-[#FAF3EA] leading-relaxed">
                          {addr.addressDetail}
                        </p>
                      </div>
                    ))
                  )}
                </div>

                <div className="flex items-center justify-between pt-3 border-t border-outline-variant/30 dark:border-[var(--dark-border)] text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      setNewAddrName(user?.name || "");
                      setNewAddrPhone(
                        user?.phone ? formatPhoneNumber(user.phone) : "",
                      );
                      setNewAddrDetail("");
                      setIsAddingAddressInModal(true);
                    }}
                    className="px-3.5 py-2 rounded-lg bg-primary/10 text-primary hover:bg-primary/20 font-semibold transition-colors cursor-pointer"
                  >
                    + Thêm địa chỉ mới
                  </button>
                  <Link
                    to={ROUTES.PROFILE}
                    onClick={() => setIsAddressModalOpen(false)}
                    className="text-secondary hover:text-primary font-medium hover:underline flex items-center gap-1"
                  >
                    <span>Quản lý sổ địa chỉ</span>
                    <span className="material-symbols-outlined text-[14px]">
                      arrow_forward
                    </span>
                  </Link>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
