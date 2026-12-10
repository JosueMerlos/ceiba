// Starts the booking page's only startup request while the app's JS is still downloading: on a slow phone network that
// overlaps a whole round trip. A plain script outside the bundle so it runs as soon as it arrives; the app takes the
// response when the URL matches (src/api/public-api.ts) and otherwise asks again.
(function () {
  var match = /^\/c\/([^/]+)/.exec(location.pathname);
  if (!match) return;
  var url = "/api/public/v1/c/" + encodeURIComponent(decodeSlug(match[1]));
  window.__bookingPage = {
    url: url,
    response: fetch(url, { headers: { Accept: "application/json" } }),
  };

  function decodeSlug(segment) {
    try {
      return decodeURIComponent(segment);
    } catch {
      return segment;
    }
  }
})();
