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
  CheckConsent? _consent;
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
      final CheckConsent c = await OpsApi.instance.consentStatus();
      if (!mounted) return;
      if (!c.allowed) {
        setState(() {
          _consent = c;
          _report = null;
          _error = null;
          _loading = false;
        });
        return;
      }
      final SystemReport r = await OpsApi.instance.systemReport();
      if (!mounted) return;
      setState(() {
        _consent = c;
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

  Future<void> _grant() async {
    setState(() => _loading = true);
    try {
      await OpsApi.instance.grantConsent(note: 'Allowed from the console');
      await _load();
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _error = e;
        _loading = false;
      });
    }
  }

  Future<void> _revoke() async {
    try {
      await OpsApi.instance.revokeConsent();
    } catch (_) { /* the gate is closed either way */ }
    if (!mounted) return;
    setState(() {
      _report = null;
      _terminals.clear();
    });
    await _load();
  }

  String _expiryLabel() {
    final String? iso = _consent?.expiresAt;
    if (iso == null) return '';
    final DateTime? d = DateTime.tryParse(iso);
    if (d == null) return '';
    final DateTime local = d.toLocal();
    final int mins = local.difference(DateTime.now()).inMinutes;
    return '${local.hour.toString().padLeft(2, '0')}:${local.minute.toString().padLeft(2, '0')}'
        '${mins >= 0 ? ' · ${mins + 1} min left' : ''}';
  }

  /// The permission, at any time — not only on first use. After it is granted the
  /// prompt is replaced by a banner, and without this there is no way to see the
  /// terms or the expiry again except by waiting or withdrawing blind.
  Future<void> _showPermission() async {
    final CheckConsent? c = _consent;
    final bool allowed = c?.allowed == true;
    final int minutes = ((c?.ttlMs ?? 600000) / 60000).round();
    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      builder: (BuildContext ctx) {
        final ThemeData t = Theme.of(ctx);
        return Padding(
          padding: EdgeInsets.only(
              left: 20, right: 20, top: 4, bottom: MediaQuery.of(ctx).viewInsets.bottom + 20),
          child: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: <Widget>[
                Row(children: <Widget>[
                  Icon(allowed ? Icons.lock_open : Icons.lock_outline,
                      color: allowed ? Palette.accent : const Color(0xFF8A6D1F)),
                  const SizedBox(width: 10),
                  Expanded(
                    child: Text(allowed ? 'Permission granted' : 'Permission needed',
                        style: t.textTheme.titleMedium),
                  ),
                ]),
                const SizedBox(height: 6),
                Text(
                  allowed
                      ? 'Approved by ${c!.by} · ${c.source} · until ${_expiryLabel()}. '
                          'It expires on its own, and you can withdraw it now.'
                      : 'The check runs read-only probes against this machine. '
                          'Nothing runs until you allow it.',
                  style: t.textTheme.bodySmall,
                ),
                const SizedBox(height: 14),
                Text('What it reads', style: t.textTheme.labelLarge),
                const SizedBox(height: 6),
                for (final MapEntry<String, String> e in (c?.scopes ?? const <String, String>{}).entries)
                  Padding(
                    padding: const EdgeInsets.only(bottom: 4, left: 2),
                    child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: <Widget>[
                      const Padding(
                        padding: EdgeInsets.only(top: 6, right: 8),
                        child: Icon(Icons.circle, size: 5, color: Color(0xFF8A6D1F)),
                      ),
                      Expanded(child: Text(e.value, style: t.textTheme.bodySmall)),
                    ]),
                  ),
                const SizedBox(height: 10),
                Text(
                  'It never reads patient records, passwords, keys or tokens, and nothing leaves this computer.',
                  style: t.textTheme.bodySmall?.copyWith(color: t.colorScheme.outline),
                ),
                const SizedBox(height: 16),
                if (allowed)
                  OutlinedButton.icon(
                    onPressed: () async {
                      Navigator.pop(ctx);
                      await _revoke();
                    },
                    icon: const Icon(Icons.lock_outline),
                    label: const Text('Withdraw permission'),
                  )
                else
                  FilledButton.icon(
                    onPressed: () async {
                      Navigator.pop(ctx);
                      await _grant();
                    },
                    icon: const Icon(Icons.lock_open),
                    label: Text('Allow for $minutes minutes'),
                  ),
                const SizedBox(height: 6),
                TextButton(
                  onPressed: () => Navigator.pop(ctx),
                  child: const Text('Close'),
                ),
              ],
            ),
          ),
        );
      },
    );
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
          IconButton(
            tooltip: _consent?.allowed == true ? 'Permission granted — review' : 'Permission required',
            onPressed: _showPermission,
            icon: Icon(
              _consent?.allowed == true ? Icons.lock_open : Icons.lock_outline,
              color: _consent?.allowed == true ? const Color(0xFFB7F0C2) : Colors.white,
            ),
          ),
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
          : (_consent != null && !_consent!.allowed)
              ? _permissionPanel(t)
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
                      if (_consent?.allowed == true) ...<Widget>[
                        const SizedBox(height: 8),
                        InkWell(
                          borderRadius: BorderRadius.circular(10),
                          onTap: _showPermission,
                          child: Container(
                          padding: const EdgeInsets.fromLTRB(12, 6, 6, 6),
                          decoration: BoxDecoration(
                            color: Palette.accent.withValues(alpha: 0.08),
                            borderRadius: BorderRadius.circular(10),
                          ),
                          child: Row(children: <Widget>[
                            Icon(Icons.verified_user_outlined, size: 16, color: Palette.accent),
                            const SizedBox(width: 8),
                            Expanded(
                              child: Text(
                                'Approved by ${_consent!.by} · ${_consent!.source} · until ${_expiryLabel()}',
                                style: t.textTheme.bodySmall,
                              ),
                            ),
                            TextButton(
                              onPressed: _showPermission,
                              style: TextButton.styleFrom(visualDensity: VisualDensity.compact),
                              child: const Text('Details', style: TextStyle(fontSize: 12)),
                            ),
                          ]),
                          ),
                        ),
                      ],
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
                      const SizedBox(height: 10),
                      Text(
                        'To check that these probes are real, run this in front of anyone who doubts it:',
                        style: t.textTheme.bodySmall?.copyWith(color: t.colorScheme.outline),
                      ),
                      const SizedBox(height: 4),
                      const SelectableText(
                        'node --env-file=backend/.env docs/tools/prove-system-check.js',
                        style: TextStyle(fontFamily: 'monospace', fontSize: 11.5),
                      ),
                      const SizedBox(height: 4),
                      Text(
                        'It lists the module folders, hides a real file, shows the check go red, '
                        'restores it, and writes a dated record to docs/lab/module19/evidence/proof/.',
                        style: t.textTheme.bodySmall?.copyWith(color: t.colorScheme.outline),
                      ),
                    ],
                  ),
                ),
    );
  }
  /// The permission prompt. The server enforces it, so this text has to be the
  /// whole truth: what is read, what is not, how long it lasts, how to withdraw.
  Widget _permissionPanel(ThemeData t) {
    final CheckConsent? c = _consent;
    final int minutes = ((c?.ttlMs ?? 600000) / 60000).round();
    final List<MapEntry<String, String>> scopes =
        (c?.scopes ?? const <String, String>{}).entries.toList();

    Widget bullet(String text) => Padding(
          padding: const EdgeInsets.only(bottom: 4, left: 2),
          child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: <Widget>[
            const Padding(
              padding: EdgeInsets.only(top: 6, right: 8),
              child: Icon(Icons.circle, size: 5, color: Color(0xFF8A6D1F)),
            ),
            Expanded(child: Text(text, style: t.textTheme.bodySmall)),
          ]),
        );

    return ListView(
      padding: const EdgeInsets.fromLTRB(16, 16, 16, 28),
      children: <Widget>[
        Container(
          padding: const EdgeInsets.all(18),
          decoration: BoxDecoration(
            color: const Color(0xFF8A6D1F).withValues(alpha: 0.07),
            borderRadius: BorderRadius.circular(14),
            border: Border.all(color: const Color(0xFF8A6D1F).withValues(alpha: 0.35)),
          ),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: <Widget>[
            Row(children: <Widget>[
              const Icon(Icons.admin_panel_settings_outlined, color: Color(0xFF8A6D1F)),
              const SizedBox(width: 10),
              Expanded(
                child: Text('Allow the system check to inspect this machine?',
                    style: t.textTheme.titleMedium),
              ),
            ]),
            const SizedBox(height: 10),
            Text(
              'The check runs read-only probes against this copy of the clinic system and '
              'reports what it finds. It will:',
              style: t.textTheme.bodyMedium,
            ),
            const SizedBox(height: 8),
            for (final MapEntry<String, String> e in scopes) bullet(e.value),
            const SizedBox(height: 10),
            Text('It will not:', style: t.textTheme.bodyMedium),
            bullet('change any data, or write any file'),
            bullet('send anything off this computer'),
            bullet('read patient records, passwords, keys or tokens'),
            const SizedBox(height: 12),
            Text(
              'Approval lasts $minutes minutes, applies to '
              '${ClinicApi.instance.displayName}, and can be withdrawn at any time.',
              style: t.textTheme.bodySmall?.copyWith(color: t.colorScheme.outline),
            ),
          ]),
        ),
        const SizedBox(height: 14),
        FilledButton.icon(
          onPressed: _loading ? null : _grant,
          icon: const Icon(Icons.lock_open),
          label: Text('Allow for $minutes minutes'),
        ),
        const SizedBox(height: 8),
        OutlinedButton.icon(
          onPressed: _loading ? null : _load,
          icon: const Icon(Icons.refresh),
          label: const Text('Check again'),
        ),
        const SizedBox(height: 20),
        Text(
          'To approve it from Windows instead, run this on the machine hosting the server:',
          style: t.textTheme.bodySmall?.copyWith(color: t.colorScheme.outline),
        ),
        const SizedBox(height: 6),
        SelectableText(
          r'powershell -ExecutionPolicy Bypass -File docs\tools\approve-system-check.ps1',
          style: t.textTheme.bodySmall?.copyWith(fontFamily: 'monospace', fontSize: 11.5),
        ),
        const SizedBox(height: 6),
        Text(
          'It shows a Windows dialog, then records the answer in backend\\.system-consent.json, '
          'which the server accepts for the same ten minutes.',
          style: t.textTheme.bodySmall?.copyWith(color: t.colorScheme.outline),
        ),
      ],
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
