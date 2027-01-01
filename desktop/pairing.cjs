function encodeInvite({ host, room, secret, token }) {
  const packed = (hex) =>
    String.fromCharCode(...hex.match(/../g).map((pair) => parseInt(pair, 16)));
  return (
    "iwp." +
    btoa(packed(room) + atob(secret) + packed(token) + new URL(host).origin)
  );
}
function decodeInvite(text) {
  if (!text.trim().startsWith("iwp.")) throw Error("配对码格式有误");
  const data = atob(text.trim().slice(4));
  if (data.length < 90 || data.length > 520) throw Error("配对码长度有误");
  const hex = (str) =>
    Array.from(str, (c) => c.charCodeAt(0).toString(16).padStart(2, "0")).join(
      "",
    );
  const host = data.slice(80);
  if (new URL(host).origin !== host) throw Error("服务地址无效");
  return {
    room: hex(data.slice(0, 16)),
    secret: btoa(data.slice(16, 48)),
    token: hex(data.slice(48, 80)),
    host,
  };
}
module.exports = { encodeInvite, decodeInvite };
