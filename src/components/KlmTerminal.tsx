import { useEffect, useRef, useState } from 'react';
import { Terminal } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import { Maximize2, Minimize2, RotateCcw, Terminal as TerminalIcon, Trash2 } from 'lucide-react';
import '@xterm/xterm/css/xterm.css';
import { WebglAddon } from '@xterm/addon-webgl';

export function KlmTerminal() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const termRef = useRef<Terminal | null>(null);
  const fitAddonRef = useRef<FitAddon | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const [connected, setConnected] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [sessionKey, setSessionKey] = useState(0);

  useEffect(() => {

    
    if (!containerRef.current) return;

    const term = new Terminal({
      cursorBlink: true,
      cursorStyle: 'underline',
      fontSize: 13,
      lineHeight: 1.3,
      letterSpacing: 0,
      fontWeight: '400',
      fontWeightBold: '400',
      drawBoldTextInBrightColors: false,
      customGlyphs: true,
      scrollback: 3000,
      fontFamily: '"DejaVu Sans Mono", "Liberation Mono", monospace',
      theme: {
        background: '#090B0E',
        foreground: '#D4D4D8',
        cursor: '#38BDF8',
        cursorAccent: '#090B0E',
        selectionBackground: '#1E293B',
        black: '#18181B',
        red: '#F87171',
        green: '#34D399',
        yellow: '#FBBF24',
        blue: '#60A5FA',
        magenta: '#C084FC',
        cyan: '#22D3EE',
        white: '#D4D4D8',
        brightBlack: '#52525B',
        brightWhite: '#F4F4F5',
      },
    });
const fitAddon = new FitAddon();
term.loadAddon(fitAddon);
term.open(containerRef.current);

try {
  const webglAddon = new WebglAddon();
  webglAddon.onContextLoss(() => webglAddon.dispose());
  term.loadAddon(webglAddon);
} catch {
  // Fallback Canvas si WebGL indisponible
}

    termRef.current = term;
    fitAddonRef.current = fitAddon;

    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${proto}//${window.location.host}/ws/term`;
    const ws = new WebSocket(wsUrl);
    wsRef.current = ws;
    const syncSize = () => {
    if (!fitAddonRef.current || !termRef.current || !containerRef.current?.clientWidth || !containerRef.current.clientHeight) return;
      fitAddonRef.current.fit();

      if (ws.readyState === WebSocket.OPEN) {
        ws.send(
          JSON.stringify({
        type: 'resize',
        cols: termRef.current.cols,
        rows: termRef.current.rows,
      })
    );
  }
};


    ws.onopen = () => {
      setConnected(true);
      syncSize();
      term.focus();
    };

    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data);
        if (msg.type === 'data') {
          term.write(msg.data);
        } else if (msg.type === 'exit') {
          term.writeln(`\r\n\x1b[90m[Session ended · code ${msg.code ?? 0}]\x1b[0m`);
          setConnected(false);
        }
      } catch {
        // Ignore
      }
    };

    ws.onclose = () => {
      setConnected(false);
    };

    term.onData((data) => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'input', data }));
      }
    });

    const resizeObserver = new ResizeObserver(() => {
      requestAnimationFrame(syncSize);
    });
    resizeObserver.observe(containerRef.current);

    return () => {
      resizeObserver.disconnect();
      ws.close();
      term.dispose();
    };
  }, [sessionKey]);

  useEffect(() => {
    const timer = setTimeout(() => {
      if (fitAddonRef.current && termRef.current) {
        fitAddonRef.current.fit();
        const safeCols = Math.max(40, termRef.current.cols - 2);
        const safeRows = Math.max(8, termRef.current.rows - 1);
        termRef.current.resize(safeCols, safeRows);

        if (wsRef.current?.readyState === WebSocket.OPEN) {
          wsRef.current.send(
            JSON.stringify({
              type: 'resize',
              cols: safeCols,
              rows: safeRows,
            })
          );
        }
      }
    }, 60);
    return () => clearTimeout(timer);
  }, [expanded]);

  return (
    <section className="bg-[#12151C] border border-zinc-800/80 rounded-lg overflow-hidden shadow-lg">
      <div className="px-4 py-2.5 bg-[#161A23] border-b border-zinc-800/80 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <TerminalIcon className="w-4 h-4 text-sky-400" />
          <h2 className="font-serif text-sm font-medium text-zinc-100">
            KLM Interactive Shell
          </h2>
          <span
            className={`inline-flex items-center gap-1.5 text-[11px] font-mono px-2 py-0.5 rounded-full border ${
              connected
                ? 'bg-emerald-950/60 text-emerald-300 border-emerald-800/60'
                : 'bg-zinc-900 text-zinc-500 border-zinc-800'
            }`}
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                connected ? 'bg-emerald-400 animate-pulse' : 'bg-zinc-600'
              }`}
            />
            {connected ? 'Connected' : 'Disconnected'}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => termRef.current?.clear()}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs bg-[#0B0D11] text-zinc-300 border border-zinc-800 hover:border-zinc-600 transition-colors cursor-pointer"
            title="Clear output"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Clear</span>
          </button>
          <button
            type="button"
            onClick={() => setSessionKey((k) => k + 1)}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs bg-[#0B0D11] text-zinc-300 border border-zinc-800 hover:border-zinc-600 transition-colors cursor-pointer"
            title="Restart session"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Restart</span>
          </button>
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="inline-flex items-center gap-1 px-2 py-1 rounded text-xs bg-[#0B0D11] text-zinc-300 border border-zinc-800 hover:border-zinc-600 transition-colors cursor-pointer"
            title={expanded ? 'Compact height' : 'Expand height'}
          >
            {expanded ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      <div className="flex flex-wrap gap-2 p-2" aria-label="Commandes rapides">
        {['status', 'dream', 'nap', 'meditate', 'council', 'compact'].map((command) => (
          <button key={command} className="wiki-button" disabled={!connected} onClick={() => {
            if (wsRef.current?.readyState === WebSocket.OPEN) {
              wsRef.current.send(JSON.stringify({ type: 'input', data: `${command}\r` }));
              termRef.current?.focus();
            }
          }}>{command}</button>
        ))}
      </div>
      <div className="px-3 py-2.5 bg-[#090B0E] overflow-hidden">
        <div
          ref={containerRef}
          onClick={() => termRef.current?.focus()}
          className={`w-full overflow-hidden transition-all duration-200 ${
            expanded ? 'h-[65vh]' : 'h-80'
          }`}
        />
      </div>
    </section>
  );
}
