import { useEffect, useState } from 'react';

export function usePolicyResource(load, code) {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState(null);

  useEffect(() => {
    const controller = new AbortController();
    const config = { signal: controller.signal };
    const request = code === undefined ? load(config) : load(code, config);
    request.then(
      (data) => {
        if (!controller.signal.aborted) setResult({ attempt, code, data });
      },
      (error) => {
        if (!controller.signal.aborted) setResult({ attempt, code, error });
      },
    );
    return () => controller.abort();
  }, [attempt, code, load]);

  const current = result?.attempt === attempt && result.code === code ? result : null;
  return { ...current, loading: !current, reload: () => setAttempt(value => value + 1) };
}
