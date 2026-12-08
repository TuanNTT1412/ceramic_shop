import React, { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import { Mail, Phone } from "lucide-react";
import { useToast, useTheme } from "../../context";
import { ROUTES } from "../../constants";
import { categoryApi, newsletterApi, policyApi } from "../../api";
import { getErrorMessage } from "../../utils/format";

const MAX_FOOTER_CATEGORIES = 5;

export const Footer = () => {
  const [email, setEmail] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [categories, setCategories] = useState(() => {
    const cached = categoryApi.getCachedCategories()?.data;
    return Array.isArray(cached) ? cached.slice(0, MAX_FOOTER_CATEGORIES) : [];
  });
  const [policies, setPolicies] = useState([]);
  const toast = useToast();
  const { isDark } = useTheme();
  const currentYear = new Date().getFullYear();

  useEffect(() => {
    let isMounted = true;
    const fetchCategories = async () => {
      try {
        const res = await categoryApi.getCategories();
        if (isMounted && Array.isArray(res?.data)) {
          setCategories(res.data.slice(0, MAX_FOOTER_CATEGORIES));
        }
      } catch {
        // Giữ trống nếu chưa tải được danh mục
      }
    };
    const fetchPolicies = async () => {
      try {
        const list = await policyApi.listPublished();
        if (isMounted && Array.isArray(list)) {
          setPolicies(list);
        }
      } catch {
        // Giữ trống nếu chưa tải được chính sách công bố
      }
    };
    fetchCategories();
    fetchPolicies();
    return () => {
      isMounted = false;
    };
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    const trimmed = email.trim();
    if (!trimmed || isSubmitting) return;

    setIsSubmitting(true);
    try {
      const res = await newsletterApi.subscribe(trimmed);
      toast.success(res?.message || `Đã lưu email "${trimmed}" vào sổ thông báo mẻ lò mới.`);
      setEmail("");
    } catch (err) {
      toast.error(getErrorMessage(err, "Chưa thể ghi danh lúc này. Vui lòng thử lại sau."));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <footer
      id="footer"
      className="w-full bg-[#f5eee6] dark:bg-[var(--dark-bg-card)] border-t border-[#e5d8cb] dark:border-[var(--dark-border)] text-[#6b584a] dark:text-[#FAF3EA] font-sans transition-colors duration-300 ease-in-out"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-8 pt-12 pb-8">
        {/* 2. Lưới 4 cột nội dung chính */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-10 pb-12 border-b border-[#e5d8cb] dark:border-[var(--dark-border)]">
          {/* Cột 1: Dấu ấn thương hiệu & Xưởng chế tác */}
          <div className="space-y-4">
            <div className="flex items-center gap-3">
              <div className="relative h-11 w-11 shrink-0">
                <img
                  src="/images/logo_v1.png"
                  alt="Hữu Nhật Logo"
                  className={`absolute inset-0 h-full w-full object-contain transition-opacity duration-300 ${
                    isDark ? "opacity-0 pointer-events-none" : "opacity-100"
                  }`}
                />
                <img
                  src="/images/logo_dark.png"
                  alt="Hữu Nhật Logo"
                  className={`absolute inset-0 h-full w-full object-contain transition-opacity duration-300 ${
                    isDark ? "opacity-100" : "opacity-0 pointer-events-none"
                  }`}
                />
              </div>
              <div>
                <span className="font-serif text-lg font-bold tracking-wider text-[#2b221b] dark:text-[#FAF3EA] uppercase block">
                  Hữu Nhật
                </span>
                <span className="text-[10px] tracking-widest text-[#9c8270] dark:text-[#C6B5A7] uppercase">
                  Gốm Sứ Nghệ Thuật
                </span>
              </div>
            </div>

            <div className="pt-2 space-y-2.5 text-xs text-[#524337] dark:text-[#C6B5A7]">
              <div className="flex items-center gap-2">
                <span className="text-[#c2652a] dark:text-[#E9AD75] font-serif text-sm">
                  🕰️
                </span>
                <span>Mở cửa thưởng lãm: 08:30 – 18:00 (Hàng ngày)</span>
              </div>
              <div className="overflow-hidden rounded-xl border border-[#e5d8cb] dark:border-[var(--dark-border)] shadow-xs">
                <iframe
                  src="https://www.google.com/maps/embed?pb=!1m18!1m12!1m3!1d3719.3511940086078!2d105.2719751!3d21.2179179!2m3!1f0!2f0!3f0!3m2!1i1024!2i768!4f13.1!3m3!1m2!1s0x31348900677f7cfb%3A0xb9a03bb2756483a5!2zR-G7kW0gc-G7qSBo4buvdSBuaOG6rXQ!5e0!3m2!1svi!2s!4v1796128995167!5m2!1svi!2s"
                  title="Bản đồ Gốm sứ Hữu Nhật"
                  className="w-full h-44 block"
                  style={{ border: 0 }}
                  allowFullScreen
                  loading="lazy"
                  referrerPolicy="strict-origin-when-cross-origin"
                />
              </div>
            </div>
          </div>

          {/* Cột 2: Danh mục sản phẩm đang có */}
          <div className="space-y-3.5">
            <h4 className="font-serif text-sm font-semibold tracking-wider text-[#2b221b] dark:text-[#FAF3EA] uppercase border-b border-[#dac8b8] dark:border-[var(--dark-border)] pb-2">
              Bộ Sưu Tập Gốm
            </h4>
            <ul className="space-y-2.5 text-xs text-[#6e5d50] dark:text-[#C6B5A7]">
              {categories.length > 0 ? (
                categories.map((cat) => (
                  <li key={cat.id}>
                    <Link
                      to={ROUTES.PRODUCTS}
                      className="hover:text-[#c2652a] dark:hover:text-[#E9AD75] transition-colors flex items-center justify-between group"
                    >
                      <span>{cat.name}</span>
                      <span className="text-[10px] text-[#b09d8d] dark:text-[#A99586] group-hover:text-[#c2652a] dark:group-hover:text-[#E9AD75] transition-colors">
                        ↗
                      </span>
                    </Link>
                  </li>
                ))
              ) : (
                <li>
                  <Link
                    to={ROUTES.PRODUCTS}
                    className="hover:text-[#c2652a] dark:hover:text-[#E9AD75] transition-colors flex items-center justify-between group"
                  >
                    <span>Khám phá Bộ Sưu Tập Gốm</span>
                    <span className="text-[10px] text-[#b09d8d] dark:text-[#A99586] group-hover:text-[#c2652a] dark:group-hover:text-[#E9AD75] transition-colors">
                      ↗
                    </span>
                  </Link>
                </li>
              )}
            </ul>
          </div>

          {/* Cột 3: Liên lạc */}
          <div className="space-y-3.5">
            <h4 className="font-serif text-sm font-semibold tracking-wider text-[#2b221b] dark:text-[#FAF3EA] uppercase border-b border-[#dac8b8] dark:border-[var(--dark-border)] pb-2">
              Liên Lạc
            </h4>
            <ul className="space-y-3.5 text-xs text-[#6e5d50] dark:text-[#C6B5A7]">
              <li>
                <a
                  href="mailto:gomsuhuunhat@gmail.com"
                  className="flex items-center gap-3 hover:text-[#c2652a] dark:hover:text-[#E9AD75] transition-colors group"
                >
                  <Mail
                    className="w-4 h-4 shrink-0 text-[#c2652a] dark:text-[#E9AD75] transition-transform duration-200 group-hover:scale-105"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  <span className="truncate">gomsuhuunhat@gmail.com</span>
                </a>
              </li>
              <li>
                <a
                  href="tel:0987455546"
                  className="flex items-center gap-3 hover:text-[#c2652a] dark:hover:text-[#E9AD75] transition-colors group"
                >
                  <Phone
                    className="w-4 h-4 shrink-0 text-[#c2652a] dark:text-[#E9AD75] transition-transform duration-200 group-hover:scale-105"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  <span>09874.555.46</span>
                </a>
              </li>
              <li>
                <a
                  href="https://www.facebook.com/gomsunghethuathuunhat/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-3 hover:text-[#c2652a] dark:hover:text-[#E9AD75] transition-colors group"
                >
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={1.75}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="w-4 h-4 shrink-0 text-[#c2652a] dark:text-[#E9AD75] transition-transform duration-200 group-hover:scale-105"
                    aria-hidden="true"
                  >
                    <path d="M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z" />
                  </svg>
                  <span>Gốm Sứ Nghệ Thuật Hữu Nhật</span>
                </a>
              </li>
            </ul>

            {policies.length > 0 && (
              <div className="pt-4 space-y-2.5">
                <h5 className="font-serif text-xs font-semibold tracking-wider text-[#2b221b] dark:text-[#FAF3EA] uppercase border-b border-[#dac8b8] dark:border-[var(--dark-border)] pb-1.5">
                  Chính Sách Cửa Hàng
                </h5>
                <ul className="space-y-2 text-xs text-[#6e5d50] dark:text-[#C6B5A7]">
                  {policies.map((policy) => (
                    <li key={policy.code}>
                      <Link
                        to={`${ROUTES.POLICIES}/${encodeURIComponent(policy.code)}`}
                        className="hover:text-[#c2652a] dark:hover:text-[#E9AD75] transition-colors flex items-center justify-between gap-2 group"
                      >
                        <span className="truncate">{policy.title}</span>
                        <span className="text-[10px] text-[#b09d8d] dark:text-[#A99586] group-hover:text-[#c2652a] dark:group-hover:text-[#E9AD75] transition-colors">
                          ↗
                        </span>
                      </Link>
                    </li>
                  ))}
                  <li>
                    <Link
                      to={ROUTES.POLICIES}
                      className="text-[11px] font-medium text-[#c2652a] dark:text-[#E9AD75] hover:underline underline-offset-4"
                    >
                      Xem tất cả chính sách →
                    </Link>
                  </li>
                </ul>
              </div>
            )}
          </div>

          {/* Cột 4: Form sổ tay mở mẻ lò mới (Minimal Line Form) */}
          <div className="space-y-3.5">
            <h4 className="font-serif text-sm font-semibold tracking-wider text-[#2b221b] dark:text-[#FAF3EA] uppercase border-b border-[#dac8b8] dark:border-[var(--dark-border)] pb-2">
              Sổ Mở Mẻ Lò
            </h4>
            <p className="text-xs leading-relaxed text-[#5e4f43] dark:text-[#C6B5A7]">
              Ghi danh để nhận thông báo vào thời khắc mở cửa lò và ưu tiên
              chiêm ngưỡng các tác phẩm độc bản.
            </p>
            <form onSubmit={handleSubmit} className="pt-2 space-y-3">
              <div className="relative">
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Địa chỉ thư điện tử của bạn..."
                  className="w-full bg-transparent text-xs text-[#2b221b] dark:text-[#FAF3EA] placeholder-[#9c8270] dark:placeholder-[#A99586] pb-2 border-b border-[#c2652a]/60 dark:border-[var(--dark-border)] focus:border-[#c2652a] dark:focus:border-[#E9AD75] outline-none transition-colors"
                />
              </div>
              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full py-2.5 px-4 rounded-lg bg-[#c2652a] hover:bg-[#a85420] text-white dark:bg-[var(--dark-primary)] dark:text-[var(--dark-on-primary)] dark:hover:bg-[var(--dark-primary-hover)] text-xs font-semibold tracking-wide flex items-center justify-center gap-2 transition-all shadow-sm hover:translate-y-[-1px] cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
              >
                <span>{isSubmitting ? 'Đang Ghi Danh...' : 'Nhận Thiệp Mở Lò'}</span>
                <span className="font-serif">→</span>
              </button>
            </form>
            <span className="block text-[10px] text-[#8f7969] dark:text-[#A99586] italic font-serif">
              * Tối đa 1–2 thông báo mỗi tháng, tôn trọng sự yên tĩnh của bạn.
            </span>
          </div>
        </div>

        {/* 3. Dải thông tin bản quyền & Huy hiệu chân trang */}
        <div className="pt-8 flex flex-col md:flex-row items-center justify-between gap-4 text-xs text-[#7e6c5e] dark:text-[#A99586]">
          <p>
            © 2024–{currentYear} Gốm Sứ Nghệ Thuật Hữu Nhật. Di sản thủ công Bát
            Tràng.
          </p>
          <div className="flex items-center gap-5 flex-wrap justify-center">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-[#3f784c] dark:bg-[var(--dark-success)]"></span>
              Đóng gói gỗ an toàn
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-[#c2652a] dark:bg-[var(--dark-primary)]"></span>
              Bảo hiểm bể vỡ
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-[#b87333] dark:bg-[var(--dark-warning)]"></span>
              Men tro nung củi 1.300°C
            </span>
          </div>
        </div>
      </div>
    </footer>
  );
};

export default Footer;
