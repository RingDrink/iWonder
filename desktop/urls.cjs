function feedUrl(input) {
  let url;
  try {
    url = new URL(input);
  } catch {
    throw Error("请检查订阅地址");
  }
  if (
    url.protocol !== "https:" ||
    url.port ||
    !url.hostname.includes(".") ||
    /^([0-9]+\.){3}[0-9]+$/.test(url.hostname) ||
    /\.(local|localhost|internal|home|lan)\.?$/i.test(url.hostname) ||
    url.username ||
    url.password ||
    url.href.length > 2048
  )
    throw Error("请使用不含账号凭据的公开 HTTPS 域名");
  return url.href;
}
function canonical(input) {
  const u = new URL(input);
  for (const name of [...u.searchParams.keys()])
    if (/^(utm_.+|fbclid|gclid|mc_eid|mc_cid)$/i.test(name))
      u.searchParams.delete(name);
  u.hash = "";
  return u.href;
}
module.exports = { feedUrl, canonical };
