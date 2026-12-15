import { BASE_URL } from "./config";

type Result<T, E = Error> =
    | { ok: true; data: T }
    | { ok: false; error: E };

type Outcome<T> = Result<T> | { aborted: true };

type RequestOptions = {
    method?: string;
    body?: unknown;
    setLoading?: (isLoading: boolean) => void;
};

export const request = <T>(url: string, options: RequestOptions = {}) => {
    const controller = new AbortController();
    let ignore = false;

    options.setLoading?.(true);

    const pending: Promise<Outcome<T>> = (async () => {
        try {
            const response = await fetch(`${BASE_URL}${url}`, {
                method: options.method ?? "GET",
                headers: { "Content-Type": "application/json" },
                credentials: "include",
                body: options.body ? JSON.stringify(options.body) : undefined,
                signal: controller.signal,
            });

            if (!response.ok) {
                return { ok: false, error: new Error(`HTTP ${response.status}`) };
            }

            const data = (await response.json()) satisfies T;
            return { ok: true, data };
        } catch (error) {
            if (error instanceof Error && error.name === "AbortError") {
                return { aborted: true };
            }

            return {
                ok: false,
                error: error instanceof Error ? error : new Error(String(error)),
            };
        }
    })();

    const abort = () => {
        ignore = true;
        controller.abort();
    };

    return {
        then(onResult: (result: Result<T>) => void) {
            void pending.then((result) => {
                if (ignore || "aborted" in result) return;

                onResult(result);
                if (!ignore) options.setLoading?.(false);
            });

            return abort;
        },
    };
};
