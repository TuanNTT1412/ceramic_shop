import { Link, useParams } from 'react-router-dom';
import { policyApi } from '../../api';
import { PolicyMarkdown } from '../../components/shared/PolicyMarkdown';
import { ROUTES } from '../../constants';
import { usePolicyResource } from '../../hooks/usePolicyResource';
import { formatDate } from '../../utils/format';

const linkClass = 'font-semibold text-primary underline underline-offset-4';

function PublishedDate({ date }) {
  return date && <p className="text-sm text-on-surface-variant">Công bố ngày <time dateTime={date}>{formatDate(date, false)}</time></p>;
}

function PolicyList({ policies }) {
  if (!policies.length) return <p>Hiện chưa có chính sách được công bố.</p>;
  return (
    <ul className="grid gap-4 sm:grid-cols-2">
      {policies.map(policy => (
        <li key={policy.code} className="rounded-xl border border-outline-variant/40 bg-surface-container-low p-5">
          <Link className={linkClass} to={`${ROUTES.POLICIES}/${encodeURIComponent(policy.code)}`}>{policy.title}</Link>
          <div className="mt-2"><PublishedDate date={policy.publishedAt} /></div>
        </li>
      ))}
    </ul>
  );
}

export function PoliciesPage() {
  const { code } = useParams();
  const { data, error, loading, reload } = usePolicyResource(
    code ? policyApi.getPublished : policyApi.listPublished, code,
  );
  const missing = error?.response?.status === 404;

  return (
    <main className="mx-auto w-full max-w-4xl px-4 py-10 text-on-surface sm:px-8 sm:py-14">
      {code && <Link className={linkClass} to={ROUTES.POLICIES}>Tất cả chính sách</Link>}
      <h1 className="mb-4 mt-3 break-words font-headline text-3xl font-bold sm:text-4xl">
        {code ? data?.title || 'Chính sách cửa hàng' : 'Chính sách cửa hàng'}
      </h1>
      {loading && <p role="status">Đang tải chính sách…</p>}
      {missing && <p role="alert">Không tìm thấy chính sách đang công bố.</p>}
      {error && !missing && (
        <div role="alert" className="space-y-3">
          <p>Không thể tải chính sách lúc này.</p>
          <button type="button" className={linkClass} onClick={reload}>Thử lại</button>
        </div>
      )}
      {data && (code ? (
        <article className="space-y-5 rounded-xl border border-outline-variant/40 bg-surface-container-low p-5 sm:p-8">
          <PublishedDate date={data.publishedAt} />
          <PolicyMarkdown content={data.content} />
        </article>
      ) : <PolicyList policies={data} />)}
    </main>
  );
}
