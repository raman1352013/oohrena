// A pretend Cloudflare R2 for the tests and the launch rehearsal. It keeps objects in memory and refuses the headers that
// R2's documentation marks "Feature Not Implemented" for putting an object (https://developers.cloudflare.com/r2/api/s3/api/,
// read on 24 Dec 2026), and the SDK's trailing checksums, which that page doesn't mention. The testing site keeps its files
// in the database, so without this nothing would show that uploads work with a bucket.
import http from "node:http";

const NOT_IMPLEMENTED = /^x-amz-(server-side-encryption(-context|-aws-kms-key-id|-bucket-key-enabled)?|acl|grant-.+|tagging|object-lock-.+|request-payer|expected-bucket-owner|website-redirect-location)$/;

/** Starts it on a free port. `objects` maps "bucket/key" to { body, type }; `refused` lists what it said no to. */
export async function startFakeR2() {
  const objects = new Map();
  const refused = [];
  const server = http.createServer((req, res) => {
    const parts = [];
    req.on("data", (d) => parts.push(d));
    req.on("end", () => {
      const fail = (status, code, message) => {
        if (status === 501) refused.push(message);
        res.writeHead(status, { "content-type": "application/xml" });
        res.end(req.method === "HEAD" ? undefined : `<?xml version="1.0" encoding="UTF-8"?><Error><Code>${code}</Code><Message>${message}</Message></Error>`);
      };
      const header = Object.keys(req.headers).find((h) => NOT_IMPLEMENTED.test(h));
      if (header) return fail(501, "NotImplemented", `Header '${header}' with value '${req.headers[header]}' not implemented`);
      if (/^STREAMING-/.test(req.headers["x-amz-content-sha256"] ?? "")) return fail(501, "NotImplemented", `${req.headers["x-amz-content-sha256"]} not implemented`);
      // An endpoint that is an IP address always gets the bucket in the path: /bucket/key.
      const name = decodeURIComponent(new URL(req.url, "http://x").pathname.slice(1));
      if (req.method === "PUT") {
        objects.set(name, { body: Buffer.concat(parts), type: req.headers["content-type"] });
        res.writeHead(200, { etag: '"x"' });
        return res.end();
      }
      const o = objects.get(name);
      if (!o) return fail(404, "NoSuchKey", "The specified key does not exist.");
      res.writeHead(200, { "content-type": o.type, "content-length": o.body.length, etag: '"x"' });
      return res.end(req.method === "HEAD" ? undefined : o.body);
    });
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  return {
    endpoint: `http://127.0.0.1:${server.address().port}`,
    objects,
    refused,
    stop: () => {
      server.closeAllConnections();
      server.close();
    },
  };
}
