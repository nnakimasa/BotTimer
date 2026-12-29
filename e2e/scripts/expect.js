var r = json(http.get('http://127.0.0.1:8787/test/expect?log=' + WANT).body);
if (!r.ok) throw new Error('SwitchBot に届いた命令が違う。期待：' + WANT + ' 実際：' + r.got);
