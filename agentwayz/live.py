"""Foreground mirror of one authorized drive. Journal and camera writes use the normal local handler."""
import json
import secrets
import time
import types

from . import view_receipt

from . import server, board, follow, activity, captions, continuity, conversation, engine

class View(server.Handler):
    def do_POST(self):
        if self.path == '/view-receipt':
            return view_receipt.receive(self)
        if self.headers.get('Origin')!='http://'+self.headers.get('Host',''):
            return self.reply(403,{'error':'Local requests only'})
        return super().do_POST()
    def reply(self,code,body,kind='application/json',extra=None):
        # The Wayz handler can reject an expired page before reading its POST.
        # Do not reuse that socket for another navigation.
        if self.command=='POST':
            self.close_connection=True
            extra={**(extra or {}),'Connection':'close'}
        super().reply(code,body,kind,extra)
    def events(self,q):
        mid = self.server.mid
        self.send_response(200)
        self.send_header('Content-Type','text/event-stream')
        self.send_header('Cache-Control','no-store')
        self.send_header('Connection','close')
        self.end_headers()
        self.close_connection=True
        def emit(**value):
            self.wfile.write(b'data: '+json.dumps(value,ensure_ascii=False).encode('utf-8','replace')+b'\n\n')
            self.wfile.flush()
        views = self.server.views
        token = views.open() if views else None
        try:
            events=board.read(mid)
            cursor=events[-1]['n'] if events else 0
            if views:
                views.sent(token, cursor)
            emit(map=mid,events=events)
            emit(can=['shown','decide','update','follow','camera',*server.ASSETS],runs='love')
            emit(ready=True,clock=time.time(), **({"viewStream": token} if views else {}))
            tracking=None
            seen=last=link_at=0
            project=''
            last_beat=None
            while True:
                stamp=board.file_of(mid).stat().st_size
                if stamp!=seen:
                    events=board.read(mid,cursor)
                    if events:
                        cursor=events[-1]['n']
                        if views:
                            views.sent(token, cursor)
                        emit(map=mid,events=events)
                    seen=stamp
                binding=follow.read()
                state='Paused' if binding.get('paused') else 'Manual' if binding.get('runtime')=='manual' else 'Following'
                if time.monotonic()>=link_at:
                    project=continuity.destination(board.HOME)
                    link_at=time.monotonic()+12
                if (state,project)!=tracking:
                    tracking=(state,project)
                    emit(tracking=state,project=project)
                # The original Wayz process owns capture. Mirror only what its
                # one-drive page already exposes. Never start another listener.
                pulse=None if state=='Paused' else activity.read(board.HOME)
                if state!='Paused' and binding.get('captions'):
                    pulse=captions.overlay(board.HOME,pulse) or pulse
                beat={mid:{binding['name']:pulse}} if pulse else {}
                if beat!=last_beat or time.monotonic()-last>10:
                    emit(now=beat,planning={},waits='',clock=time.time(),version='love-portable')
                    last_beat=beat
                    last=time.monotonic()
                time.sleep(.25)
        except (OSError,ConnectionError):return
        finally:
            if views:
                views.close(token)

def display(mid, show, incoming, *, observer=None):
    with follow.scoped(mid):
        binding = follow.read()
        if binding["mid"] != mid or (binding["runtime"] != "manual" and
                conversation.identity(binding["runtime"])[1] != binding["sid"]):
            raise board.Refused("Open this map from the owning conversation")
        engine.story(server.PAGE)
        server.APP = types.SimpleNamespace(key=secrets.token_hex(20), following=True, look_at=lambda *a: None)
        with server.LoopbackServer(0, View) as httpd:
            httpd.mid = mid
            httpd.view_key = server.APP.key
            httpd.views = view_receipt.Views(mid, observer) if observer is not None else None
            origin = "http://127.0.0.1:" + str(httpd.server_port)
            url = origin + "/" + ("?incoming=1" if incoming else "") + "#streets/live/" + mid
            if observer is not None:
                observer(dict(kind="ready", url=url, httpd=httpd))
            else:
                print(url, flush=True)
            if show:
                from .onboarding import show as open_default
                open_default(mid, {"url":url}, True)
            httpd.serve_forever()
