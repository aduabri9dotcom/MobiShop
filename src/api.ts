const configuredUrl = import.meta.env.VITE_API_URL?.trim();

export const apiUrl = configuredUrl ? configuredUrl.replace(/\/+$/, "") : null;

export const connectionError =
  "Не удалось подключиться к базе знаний. Проверьте подключение и попробуйте снова";

async function request(
  path: string,
  options: RequestInit,
  signal: AbortSignal,
  timeout: number,
) {
  if (!apiUrl) {
    throw new Error("Не указан VITE_API_URL");
  }

  const controller = new AbortController();
  const abort = () => controller.abort();

  signal.addEventListener("abort", abort);

  if (signal.aborted) {
    controller.abort();
  }

  const timer = setTimeout(abort, timeout);

  try {
    const headers = new Headers(options.headers);
    headers.set("ngrok-skip-browser-warning", "true");

    console.log("Запрос к серверу:", `${apiUrl}${path}`);

    const response = await fetch(`${apiUrl}${path}`, {
      ...options,
      headers,
      signal: controller.signal,
    });

    if (!response.ok) {
      const details = await response.text();
      throw new Error(`HTTP ${response.status}: ${details}`);
    }

    const result = await response.json();

    console.log("Ответ сервера:", result);

    return result;
  } catch (error) {
    console.error("Ошибка подключения MobiShop:", error);
    throw error;
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", abort);
  }
}

export async function checkHealth(signal: AbortSignal) {
  const result = await request("/health", { cache: "no-store" }, signal, 30000);

  return result?.status === "ok" && result.knowledge_base_loaded === true;
}

export async function askQuestion(
  question: string,
  signal: AbortSignal,
): Promise<string> {
  const result = await request(
    "/chat",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ question }),
    },
    signal,
    120000,
  );

  if (
    result?.status !== "success" ||
    typeof result.answer !== "string" ||
    !result.answer.trim()
  ) {
    throw new Error("Некорректный ответ сервера");
  }

  return result.answer;
}
