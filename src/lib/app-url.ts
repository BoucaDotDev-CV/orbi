const productionOrigin = "https://orbi.phire.fyi";

export function resolveAppOrigin(
  configured: string | undefined,
  production: boolean,
) {
  const value =
    configured ?? (production ? productionOrigin : "http://localhost:3000");
  const url = new URL(value);
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (
    (url.protocol !== "https:" && !(url.protocol === "http:" && local)) ||
    url.username ||
    url.password ||
    url.pathname !== "/" ||
    url.search ||
    url.hash
  ) {
    throw new Error(
      "APP_URL deve ser uma origem HTTPS sem caminho, credenciais ou parâmetros. HTTP é permitido apenas em localhost.",
    );
  }
  return url.origin;
}

export function getAppOrigin() {
  return resolveAppOrigin(
    process.env.APP_URL,
    process.env.NODE_ENV === "production",
  );
}
