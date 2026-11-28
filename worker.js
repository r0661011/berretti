// Runs before static assets: sends www and http to https://berretti.be and adds Range
// support for video, which static assets lack and iOS Safari needs.
const RANGE = /^bytes=(\d*)-(\d*)$/;

function parseRange(header, size) {
    const match = RANGE.exec(header || "");
    if (!match || (!match[1] && !match[2])) return null;
    const start = match[1] ? Number(match[1]) : Math.max(size - Number(match[2]), 0);
    const end = match[1] && match[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
    return start <= end ? { start, end } : null;
}

const CANONICAL_HOST = "berretti.be";
const ALIAS_HOSTS = new Set(["www.berretti.be"]);

function canonicalRedirect(url) {
    const isAlias = ALIAS_HOSTS.has(url.hostname);
    const isInsecure = url.protocol === "http:" && url.hostname === CANONICAL_HOST;
    if (!isAlias && !isInsecure) return null;
    return Response.redirect(`https://${CANONICAL_HOST}${url.pathname}${url.search}`, 301);
}

export default {
    async fetch(request, env) {
        const url = new URL(request.url);
        const redirect = canonicalRedirect(url);
        if (redirect) return redirect;
        if (!url.pathname.startsWith("/video/")) return env.ASSETS.fetch(request);

        const asset = await env.ASSETS.fetch(request.url);
        const header = request.headers.get("Range");
        if (!header || asset.status !== 200) return asset;

        const body = await asset.arrayBuffer();
        const range = parseRange(header, body.byteLength);
        const headers = new Headers(asset.headers);
        headers.set("Accept-Ranges", "bytes");
        if (!range) {
            headers.set("Content-Range", `bytes */${body.byteLength}`);
            return new Response(null, { status: 416, headers });
        }
        headers.set("Content-Range", `bytes ${range.start}-${range.end}/${body.byteLength}`);
        headers.set("Content-Length", String(range.end - range.start + 1));
        return new Response(body.slice(range.start, range.end + 1), { status: 206, headers });
    }
};
