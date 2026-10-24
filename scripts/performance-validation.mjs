/**
 * A browser/network addition must not silently become an application's baseline.
 * Keep the raw report for diagnosis, but reject it from performance comparisons.
 * This validates observations; it never blocks requests or changes protection.
 */
export function validateMeasurement(lhr) {
  const requests = lhr.audits["network-requests"]?.details?.items || [];
  const blocking = lhr.audits["render-blocking-insight"]?.details?.items || [];
  const origin = new URL(lhr.finalDisplayedUrl || lhr.requestedUrl).origin;
  const failures = requests.filter(request =>
    ["Document", "Stylesheet", "Script", "Font"].includes(request.resourceType) &&
    (request.failed || request.statusCode >= 400));
  const unexpectedBlockingScripts = blocking.filter(resource => {
    const request = requests.find(item => item.url === resource.url);
    if (request?.resourceType !== "Script") return false;
    const url = new URL(resource.url);
    // These are the script paths emitted by Orbi and its existing edge provider.
    return url.origin === origin &&
      !url.pathname.startsWith("/_next/") && !url.pathname.startsWith("/cdn-cgi/");
  }).map(resource => {
    const url = new URL(resource.url);
    return {
      origin: url.origin,
      pathLength: url.pathname.length,
      // Avoid persisting long opaque request identifiers or query strings here.
      path: url.pathname.length > 100 ? "[opaque path]" : url.pathname,
      transferBytes: resource.totalBytes,
    };
  });
  return {
    valid: !lhr.runtimeError && !failures.length && !unexpectedBlockingScripts.length,
    runtimeError: lhr.runtimeError?.code || null,
    failedResources: failures.map(item => ({type: item.resourceType, status: item.statusCode})),
    unexpectedBlockingScripts,
  };
}
