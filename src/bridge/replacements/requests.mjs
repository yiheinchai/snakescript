// requests bridge replacement: provides a __cext_requests global with a fetch-backed,
// sync-shaped HTTP API mirroring Python's requests module.
// Pattern: SOURCE is a string of JS that runs in the emitted program and assigns
//   G.__cext_requests = {...}. factory(kernel) returns the live object for Node-side use.
//
// Transport strategy (codegen has no async/await lowering yet):
//  (a) If a synchronous XMLHttpRequest is available (browser), perform a SYNCHRONOUS
//      XHR so r.status_code / r.text / r.json() are populated immediately.
//  (b) Otherwise, fall back to a lazy Response object whose attributes are backed by
//      a fetch() promise, exposing `.__promise` and `.resolve()` so the integrator can
//      later wire it to async lowering. Guarded: throws a clear error if neither
//      fetch nor XHR is available.

export const SOURCE = `
(function(){
  var G = (typeof globalThis !== 'undefined') ? globalThis : this;
  if (G.__cext_requests) return;

  function isPlainObject(o){
    return o && typeof o === 'object' && !Array.isArray(o);
  }

  // Merge the second positional arg (options object) with trailing kwargs object.
  function normalizeOpts(opts, kwargs){
    var o = {};
    if (isPlainObject(opts)) { for (var k in opts) if (Object.prototype.hasOwnProperty.call(opts,k)) o[k]=opts[k]; }
    if (isPlainObject(kwargs)) { for (var k2 in kwargs) if (Object.prototype.hasOwnProperty.call(kwargs,k2)) o[k2]=kwargs[k2]; }
    return o;
  }

  function buildUrl(url, params){
    if (!params || !isPlainObject(params)) return url;
    var pairs = [];
    for (var k in params) {
      if (!Object.prototype.hasOwnProperty.call(params,k)) continue;
      var v = params[k];
      if (Array.isArray(v)) {
        for (var i=0;i<v.length;i++) pairs.push(encodeURIComponent(k)+'='+encodeURIComponent(v[i]));
      } else {
        pairs.push(encodeURIComponent(k)+'='+encodeURIComponent(v));
      }
    }
    if (!pairs.length) return url;
    var qs = pairs.join('&');
    return url + (url.indexOf('?') === -1 ? '?' : '&') + qs;
  }

  // Build {body, headers} from options (json/data + headers).
  function buildBody(opts){
    var headers = {};
    if (isPlainObject(opts.headers)) {
      for (var hk in opts.headers) if (Object.prototype.hasOwnProperty.call(opts.headers,hk)) headers[hk]=opts.headers[hk];
    }
    var body = undefined;
    if (opts.json !== undefined && opts.json !== null) {
      body = JSON.stringify(opts.json);
      if (!hasHeader(headers,'content-type')) headers['Content-Type'] = 'application/json';
    } else if (opts.data !== undefined && opts.data !== null) {
      if (typeof opts.data === 'string') {
        body = opts.data;
      } else if (isPlainObject(opts.data)) {
        var pairs = [];
        for (var dk in opts.data) {
          if (!Object.prototype.hasOwnProperty.call(opts.data,dk)) continue;
          pairs.push(encodeURIComponent(dk)+'='+encodeURIComponent(opts.data[dk]));
        }
        body = pairs.join('&');
        if (!hasHeader(headers,'content-type')) headers['Content-Type'] = 'application/x-www-form-urlencoded';
      } else {
        body = String(opts.data);
      }
    }
    return { body: body, headers: headers };
  }

  function hasHeader(headers, name){
    name = name.toLowerCase();
    for (var k in headers) if (Object.prototype.hasOwnProperty.call(headers,k) && k.toLowerCase()===name) return true;
    return false;
  }

  // Parse a raw header string (from XHR getAllResponseHeaders) into an object.
  function parseHeaderString(s){
    var out = {};
    if (!s) return out;
    var lines = s.trim().split(/[\\r\\n]+/);
    for (var i=0;i<lines.length;i++){
      var idx = lines[i].indexOf(':');
      if (idx > 0){
        var key = lines[i].slice(0, idx).trim();
        var val = lines[i].slice(idx+1).trim();
        out[key] = val;
      }
    }
    return out;
  }

  function headersToObject(h){
    var out = {};
    if (!h) return out;
    if (typeof h.forEach === 'function') { h.forEach(function(v,k){ out[k]=v; }); return out; }
    if (isPlainObject(h)) { for (var k in h) if (Object.prototype.hasOwnProperty.call(h,k)) out[k]=h[k]; }
    return out;
  }

  // Response-like object: status_code, ok, text, content, headers, url,
  // json(), raise_for_status().
  function Response(){
    this.status_code = 0;
    this.ok = false;
    this.text = '';
    this.content = '';
    this.headers = {};
    this.url = '';
    this.reason = '';
    this.__promise = null;
    this.__resolved = false;
  }
  Response.prototype.json = function(){
    return JSON.parse(this.text);
  };
  Response.prototype.raise_for_status = function(){
    if (this.status_code >= 400) {
      throw new Error('HTTP ' + this.status_code + ' for url: ' + this.url);
    }
    return this;
  };
  // Hook the integrator can wire to async lowering: returns the backing promise.
  Response.prototype.resolve = function(){
    return this.__promise || Promise.resolve(this);
  };

  function populateResponse(resp, status, text, headers, url, statusText){
    resp.status_code = status|0;
    resp.ok = (status >= 200 && status < 300);
    resp.text = (text == null) ? '' : String(text);
    resp.content = resp.text;
    resp.headers = headers || {};
    resp.url = url || '';
    resp.reason = statusText || '';
    resp.__resolved = true;
    return resp;
  }

  // (a) Synchronous XHR path.
  function syncXHR(method, url, opts){
    var XHR = G.XMLHttpRequest;
    var xhr = new XHR();
    xhr.open(method, url, false); // synchronous
    var built = buildBody(opts);
    for (var hk in built.headers) {
      if (Object.prototype.hasOwnProperty.call(built.headers,hk)) {
        try { xhr.setRequestHeader(hk, built.headers[hk]); } catch (e) {}
      }
    }
    xhr.send(built.body === undefined ? null : built.body);
    var resp = new Response();
    return populateResponse(
      resp,
      xhr.status,
      xhr.responseText,
      parseHeaderString(typeof xhr.getAllResponseHeaders === 'function' ? xhr.getAllResponseHeaders() : ''),
      url,
      xhr.statusText
    );
  }

  // (b) Lazy fetch-backed path.
  function lazyFetch(method, url, opts){
    var resp = new Response();
    resp.url = url;
    var built = buildBody(opts);
    var init = { method: method, headers: built.headers };
    if (built.body !== undefined) init.body = built.body;
    var p = G.fetch(url, init).then(function(r){
      return r.text().then(function(t){
        return populateResponse(resp, r.status, t, headersToObject(r.headers), r.url || url, r.statusText);
      });
    });
    resp.__promise = p;
    resp.resolve = function(){ return p; };
    return resp;
  }

  function request(method, url, opts, kwargs){
    var o = normalizeOpts(opts, kwargs);
    var fullUrl = buildUrl(url, o.params);
    var M = String(method).toUpperCase();
    if (typeof G.XMLHttpRequest === 'function') {
      return syncXHR(M, fullUrl, o);
    }
    if (typeof G.fetch === 'function') {
      return lazyFetch(M, fullUrl, o);
    }
    throw new Error('requests: no HTTP transport available');
  }

  var REQ = {
    Response: Response,
    request: function(method, url, opts, kwargs){ return request(method, url, opts, kwargs); },
    get: function(url, opts, kwargs){ return request('GET', url, opts, kwargs); },
    post: function(url, opts, kwargs){ return request('POST', url, opts, kwargs); },
    put: function(url, opts, kwargs){ return request('PUT', url, opts, kwargs); },
    'delete': function(url, opts, kwargs){ return request('DELETE', url, opts, kwargs); },
    head: function(url, opts, kwargs){ return request('HEAD', url, opts, kwargs); },
    patch: function(url, opts, kwargs){ return request('PATCH', url, opts, kwargs); },
  };

  G.__cext_requests = REQ;
})();
`;

export const factory = (kernel) => {
  const G = (typeof globalThis !== 'undefined') ? globalThis : this;
  return G.__cext_requests;
};

export default { name: 'requests', SOURCE, factory, all: null };
