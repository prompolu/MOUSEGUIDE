// The shared-guide page (site/g/): the guide is in the link after the #, which browsers never send to a server.
// readShare (src/core.ts) checks it, the same as the app does; the text is only ever set as text.
(function () {
  var data = location.hash.slice(1);
  var g = window.mgCore.readShare(data);
  if (!g) { document.getElementById('bad').hidden = false; return; }
  document.getElementById('task').textContent = g.task;
  var ol = document.getElementById('steps');
  g.steps.forEach(function (s) {
    var li = document.createElement('li');
    s.split('**').forEach(function (part, i) {
      if (i % 2) { var b = document.createElement('strong'); b.textContent = part; li.append(b); } else li.append(part);
    });
    ol.append(li);
  });
  document.getElementById('open').href = 'mouseguide://guide/#' + data; // base64url only: readShare refuses anything else
  document.getElementById('guide').hidden = false;
})();
