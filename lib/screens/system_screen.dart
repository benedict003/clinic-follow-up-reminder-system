// lib/screens/system_screen.dart
//
// "Did you follow the modules?" answered from the running system, and shown the
// way a developer would see it: press Run and the module's probes execute, one
// command at a time, and each result is typed into a terminal panel as it
// arrives. Nothing on this screen is a stored verdict — the numbers above the
// terminal come from the same run.
//
// The single exception is marked as declared: the office acceptance in Module 17
// is unsigned, and a green tick over that would be the least honest pixel in the
// product.
import 'package:flutter/material.dart';

import '../api/clinic_api.dart';
import '../api/ops_api.dart';
import '../models/ops.dart';
import '../theme/app_theme.dart';
import '../widgets/ops.dart';
import '../widgets/ui.dart';

class SystemScreen extends StatefulWidget {
  const SystemScreen({super.key});

  @override
  State<SystemScreen> createState() => _SystemScreenState();
}

class _SystemScreenState extends State<SystemScreen> {
  SystemReport? _report;
  Object? _error;
  bool _loading = true;
  bool _runningAll = false;

  /// One terminal per module, kept after the run so a tester can read it back.
  final Map<int, List<TerminalLine>> _terminals = <int, List<TerminalLine>>{};
  final Set<int> _running = <int>{};

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() => _loading = true);
    try {
      final SystemReport r = await OpsApi.instance.systemReport();
      if (!mounted) return;
      setState(() {
        _report = r;
        _error = null;
        _loading = false;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _error = e;
        _loading = false;
      });
    }
  }

  Future<void> _runModule(ModuleStatus m) async {
    if (_running.contains(m.id)) return;
    final List<TerminalLine> lines = <TerminalLine>[
      TerminalLine(kind: 'command', text: r'$ run module ' '${m.id} on this server'),
    ];
    setState(() {
      _running.add(m.id);
      _terminals[m.id] = lines;
    });
    try {
      final ModuleRun run = await OpsApi.instance.runModule(m.id);
      for (final TerminalLine line in run.lines) {
        if (!mounted) return;
        setState(() => lines.add(line));
        await Future<void>.delayed(const Duration(milliseconds: 55));
      }
      if (!mounted) return;
      setState(() => lines.add(TerminalLine(
          kind: 'time', text: '  whole run ${run.durationMs} ms')));
    } catch (e) {
      if (!mounted) return;
      setState(() => lines.add(TerminalLine(
          kind: 'fail', text: '✘ ${e is ApiException ? e.message : e}')));
    } finally {
      if (mounted) setState(() => _running.remove(m.id));
    }
  }

  Future<void> _runAll() async {
    if (_runningAll || _report == null) return;
    setState(() => _runningAll = true);
    for (final ModuleStatus m in _report!.modules) {
      await _runModule(m);
    }
    if (!mounted) return;
    setState(() => _runningAll = false);
    await _load();
  }

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    final SystemReport? r = _report;
    final int checks = r?.totals['checks'] ?? 0;
    final int declared = r?.totals['declared'] ?? 0;
    final int passing = r?.totals['passed'] ?? 0;

    return Scaffold(
      appBar: AppBar(
        title: const Text('Modules & system check'),
        actions: <Widget>[
          TextButton.icon(
            onPressed: _runningAll ? null : _runAll,
            icon: _runningAll
                ? const SizedBox(
                    height: 14, width: 14,
                    child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
                : const Icon(Icons.play_arrow, color: Colors.white, size: 18),
            label: Text(_runningAll ? 'Running…' : 'Run all',
                style: const TextStyle(color: Colors.white)),
          ),
          IconButton(
              tooltip: 'Reload the summary', onPressed: _load, icon: const Icon(Icons.refresh)),
        ],
      ),
      body: _error != null
          ? ErrorView(error: _error!, onRetry: _load)
          : _loading && r == null
              ? const LoadingView()
              : RefreshIndicator(
                  onRefresh: _load,
                  child: ListView(
                    padding: const EdgeInsets.fromLTRB(16, 12, 16, 28),
                    children: <Widget>[
                      Container(
                        padding: const EdgeInsets.all(16),
                        decoration: BoxDecoration(
                          color: Palette.teal.withValues(alpha: 0.08),
                          borderRadius: BorderRadius.circular(14),
                        ),
                        child: Row(children: <Widget>[
                          CircleAvatar(
                            radius: 24,
                            backgroundColor: Palette.teal.withValues(alpha: 0.18),
                            child: Icon(
                              passing >= checks - declared ? Icons.verified : Icons.report_problem_outlined,
                              color: Palette.teal,
                            ),
                          ),
                          const SizedBox(width: 12),
                          Expanded(
                            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: <Widget>[
                              Text('$passing of ${checks - declared} controls passing',
                                  style: t.textTheme.titleMedium),
                              Text(
                                '${r?.modules.length ?? 0} modules · $declared declared limitation · '
                                '${r?.durationMs ?? 0} ms for $checks probes',
                                style: t.textTheme.bodySmall?.copyWith(color: t.colorScheme.outline),
                              ),
                            ]),
                          ),
                        ]),
                      ),
                      const SizedBox(height: 8),
                      Text(
                        'Press Run on a module to watch its probes execute against this server.',
                        style: t.textTheme.bodySmall?.copyWith(color: t.colorScheme.outline),
                      ),
                      const SizedBox(height: 14),
                      for (final ModuleStatus m in r?.modules ?? const <ModuleStatus>[]) ...<Widget>[
                        _ModuleHeader(
                          module: m,
                          running: _running.contains(m.id) || _runningAll,
                          hasTerminal: _terminals.containsKey(m.id),
                          onRun: () => _runModule(m),
                        ),
                        for (final ModuleCheck c in m.checks)
                          Padding(
                            padding: const EdgeInsets.only(bottom: 4, left: 2),
                            child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: <Widget>[
                              Icon(
                                c.declared
                                    ? Icons.info_outline
                                    : c.ok
                                        ? Icons.check_circle
                                        : Icons.cancel_outlined,
                                size: 15,
                                color: c.declared
                                    ? const Color(0xFF8A6D1F)
                                    : c.ok
                                        ? Palette.accent
                                        : t.colorScheme.error,
                              ),
                              const SizedBox(width: 8),
                              Expanded(
                                child: Text(
                                  '${c.name}  ·  ${c.ms} ms',
                                  style: t.textTheme.bodySmall,
                                ),
                              ),
                            ]),
                          ),
                        if (_terminals.containsKey(m.id)) _Terminal(lines: _terminals[m.id]!),
                        const Divider(height: 24),
                      ],
                      Text(
                        'Generated ${formatWhen(r?.generatedAt)}',
                        style: t.textTheme.bodySmall?.copyWith(color: t.colorScheme.outline),
                      ),
                    ],
                  ),
                ),
    );
  }
}

class _ModuleHeader extends StatelessWidget {
  const _ModuleHeader({
    required this.module,
    required this.running,
    required this.hasTerminal,
    required this.onRun,
  });

  final ModuleStatus module;
  final bool running;
  final bool hasTerminal;
  final VoidCallback onRun;

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    final bool allPass = module.passed == module.checks.length;
    return Padding(
      padding: const EdgeInsets.only(top: 6, bottom: 6),
      child: Row(children: <Widget>[
        Container(
          padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
          decoration: BoxDecoration(
            color: Palette.tealDeep,
            borderRadius: BorderRadius.circular(6),
          ),
          child: Text('M${module.id}',
              style: const TextStyle(color: Colors.white, fontSize: 11, fontWeight: FontWeight.w700)),
        ),
        const SizedBox(width: 8),
        Expanded(
          child: Text(module.title,
              maxLines: 2, overflow: TextOverflow.ellipsis, style: t.textTheme.titleSmall),
        ),
        Text('${module.passed}/${module.checks.length}',
            style: t.textTheme.bodySmall?.copyWith(
                color: allPass ? Palette.accent : t.colorScheme.outline)),
        const SizedBox(width: 6),
        TextButton.icon(
          onPressed: running ? null : onRun,
          style: TextButton.styleFrom(
            visualDensity: VisualDensity.compact,
            padding: const EdgeInsets.symmetric(horizontal: 8),
          ),
          icon: running
              ? const SizedBox(height: 13, width: 13, child: CircularProgressIndicator(strokeWidth: 2))
              : Icon(hasTerminal ? Icons.replay : Icons.play_arrow, size: 16),
          label: Text(hasTerminal ? 'Run again' : 'Run', style: const TextStyle(fontSize: 12)),
        ),
      ]),
    );
  }
}

/// The terminal panel: a real run, typed out one line at a time.
class _Terminal extends StatelessWidget {
  const _Terminal({required this.lines});
  final List<TerminalLine> lines;

  static const Color _bg = Color(0xFF0D1413);

  Color _colour(String kind) => switch (kind) {
    'command' => const Color(0xFF7FD1C1),
    'ok' => const Color(0xFF7ED957),
    'fail' => const Color(0xFFFF7B72),
    'declared' => const Color(0xFFE3B341),
    'summary' => Colors.white,
    'title' => const Color(0xFFB9C6C3),
    'time' => const Color(0xFF5F6C69),
    _ => const Color(0xFF9AA7A4),
  };

  @override
  Widget build(BuildContext context) {
    return Container(
      width: double.infinity,
      margin: const EdgeInsets.only(top: 8, bottom: 6),
      padding: const EdgeInsets.fromLTRB(12, 10, 12, 12),
      decoration: BoxDecoration(
        color: _bg,
        borderRadius: BorderRadius.circular(10),
        border: Border.all(color: const Color(0xFF1E2B29)),
      ),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: <Widget>[
        Row(children: <Widget>[
          for (final Color c in <Color>[Color(0xFFFF5F57), Color(0xFFFEBC2E), Color(0xFF28C840)])
            Padding(
              padding: const EdgeInsets.only(right: 6),
              child: Container(
                width: 9, height: 9,
                decoration: BoxDecoration(color: c.withValues(alpha: 0.85), shape: BoxShape.circle),
              ),
            ),
          const SizedBox(width: 4),
          const Text('system check',
              style: TextStyle(color: Color(0xFF5F6C69), fontSize: 10.5, fontFamily: 'monospace')),
        ]),
        const SizedBox(height: 8),
        for (final TerminalLine line in lines)
          Padding(
            padding: const EdgeInsets.only(bottom: 2),
            child: Text(
              line.text,
              style: TextStyle(
                color: _colour(line.kind),
                fontSize: 11.5,
                height: 1.35,
                fontFamily: 'monospace',
                fontWeight: line.kind == 'summary' ? FontWeight.w700 : FontWeight.w400,
              ),
            ),
          ),
      ]),
    );
  }
}
