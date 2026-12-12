/* Minimal standalone runtime for the Seller Hub / Staff console mockup pages.
   Renders the <x-dc> template with {{holes}}, <sc-for>, <sc-if> and the page's
   DCLogic component, re-rendering on setState. Concept mockup only. */
(function () {
  var hide = document.createElement('style');
  hide.textContent = 'x-dc{display:none!important}';
  document.head.appendChild(hide);

  var WHOLE = /^\s*\{\{([^}]+)\}\}\s*$/;
  var ANY = /\{\{([^}]+)\}\}/g;
  var component = null, root = null, tpl = null, pending = false;

  function DCLogic(props) {
    this.props = props || {};
    this.state = {};
  }
  DCLogic.prototype.setState = function (p) {
    var patch = typeof p === 'function' ? p(this.state, this.props) : p;
    this.state = Object.assign({}, this.state, patch);
    schedule();
  };
  DCLogic.prototype.forceUpdate = function () { schedule(); };
  window.DCLogic = DCLogic;

  function schedule() {
    if (pending) return;
    pending = true;
    Promise.resolve().then(function () { pending = false; render(); });
  }

  function lookup(path, scope) {
    path = path.trim();
    if (path === 'true') return true;
    if (path === 'false') return false;
    if (path === 'null') return null;
    if (/^-?\d+(\.\d+)?$/.test(path)) return Number(path);
    if (/^'.*'$|^".*"$/.test(path)) return path.slice(1, -1);
    var parts = path.split('.');
    var v = scope[parts[0]];
    for (var i = 1; i < parts.length; i++) v = v == null ? undefined : v[parts[i]];
    return v;
  }
  function interp(str, scope) {
    return str.replace(ANY, function (m, p) {
      var v = lookup(p, scope);
      return v == null ? '' : String(v);
    });
  }
  function valueOf(attr, scope) {
    if (attr == null) return undefined;
    var m = WHOLE.exec(attr);
    return m ? lookup(m[1], scope) : attr;
  }
  function isTextField(el) {
    var t = el.localName;
    if (t === 'textarea') return true;
    if (t !== 'input') return false;
    var type = (el.getAttribute('type') || 'text').toLowerCase();
    return ['checkbox', 'radio', 'file', 'button', 'submit', 'reset', 'range', 'color'].indexOf(type) === -1;
  }

  function renderNodes(nodes, scope, parent) {
    for (var i = 0; i < nodes.length; i++) renderNode(nodes[i], scope, parent);
  }
  function renderNode(n, scope, parent) {
    if (n.nodeType === 3) { parent.appendChild(document.createTextNode(interp(n.nodeValue, scope))); return; }
    if (n.nodeType !== 1) return;
    var tag = n.localName;
    if (tag === 'helmet') return;
    if (tag === 'sc-for') {
      var list = valueOf(n.getAttribute('list'), scope) || [];
      var as = n.getAttribute('as') || 'item';
      for (var i = 0; i < list.length; i++) {
        var s = Object.create(scope);
        s[as] = list[i];
        s.$index = i;
        renderNodes(n.childNodes, s, parent);
      }
      return;
    }
    if (tag === 'sc-if') {
      if (valueOf(n.getAttribute('value'), scope)) renderNodes(n.childNodes, scope, parent);
      return;
    }
    var el = document.createElementNS(n.namespaceURI || 'http://www.w3.org/1999/xhtml', tag);
    var pendingValue, hasValue = false;
    for (var a = 0; a < n.attributes.length; a++) {
      var name = n.attributes[a].name, val = n.attributes[a].value;
      if (name.indexOf('hint-') === 0 || name === 'data-props') continue;
      var m = WHOLE.exec(val);
      if (name.indexOf('on') === 0 && m) {
        var fn = lookup(m[1], scope);
        var evt = name.slice(2).toLowerCase();
        if (evt === 'change' && isTextField(n)) evt = 'input';
        if (typeof fn === 'function') el.addEventListener(evt, fn);
        continue;
      }
      if (name === 'value') { hasValue = true; pendingValue = m ? lookup(m[1], scope) : interp(val, scope); continue; }
      if (m) {
        var v = lookup(m[1], scope);
        if (name === 'checked' || name === 'disabled') { if (v) el.setAttribute(name, ''); el[name] = !!v; }
        else if (typeof v === 'boolean') { if (name.indexOf('aria-') === 0) el.setAttribute(name, String(v)); else if (v) el.setAttribute(name, ''); }
        else if (v != null && typeof v !== 'function' && typeof v !== 'object') el.setAttribute(name, String(v));
        continue;
      }
      el.setAttribute(name, interp(val, scope));
    }
    if (tag !== 'textarea') renderNodes(n.childNodes, scope, el);
    if (hasValue) {
      var sv = pendingValue == null ? '' : String(pendingValue);
      if (tag === 'select' || tag === 'textarea') el.value = sv;
      else { el.setAttribute('value', sv); el.value = sv; }
    }
    parent.appendChild(el);
  }

  function pathOf(node) {
    var path = [];
    while (node && node !== root) {
      var p = node.parentNode;
      if (!p) return null;
      path.unshift(Array.prototype.indexOf.call(p.childNodes, node));
      node = p;
    }
    return node === root ? path : null;
  }
  function nodeAt(path) {
    var n = root;
    for (var i = 0; i < path.length && n; i++) n = n.childNodes[path[i]];
    return n;
  }

  function render() {
    var vals = component.renderVals ? component.renderVals() : {};
    var active = document.activeElement, focusPath = null, selStart = null, selEnd = null;
    if (active && root.contains(active)) {
      focusPath = pathOf(active);
      try { selStart = active.selectionStart; selEnd = active.selectionEnd; } catch (e) {}
    }
    var sx = window.scrollX, sy = window.scrollY;
    var frag = document.createDocumentFragment();
    renderNodes(tpl.content.childNodes, vals, frag);
    root.replaceChildren(frag);
    if (focusPath) {
      var f = nodeAt(focusPath);
      if (f && f.focus) {
        f.focus({ preventScroll: true });
        try { if (selStart != null) f.setSelectionRange(selStart, selEnd); } catch (e) {}
      }
    }
    window.scrollTo(sx, sy);
  }

  function boot() {
    var xdc = document.querySelector('x-dc');
    if (!xdc) return;
    var helmet = xdc.querySelector('helmet');
    if (helmet) Array.prototype.slice.call(helmet.children).forEach(function (c) { document.head.appendChild(c.cloneNode(true)); });
    tpl = document.createElement('template');
    tpl.innerHTML = xdc.innerHTML;
    root = document.createElement('div');
    root.className = 'dc-root';
    xdc.parentNode.replaceChild(root, xdc);
    var script = document.querySelector('script[type="text/x-dc"]');
    var Component = script ? new Function('DCLogic', script.textContent + '\nreturn Component;')(DCLogic) : DCLogic;
    component = new Component({});
    if (!component.state) component.state = {};
    render();
    if (component.componentDidMount) component.componentDidMount();
    if (location.hash) {
      var t = document.getElementById(location.hash.slice(1));
      if (t) t.scrollIntoView();
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
