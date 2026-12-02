// lib/screens/system_screen.dart
//
// "Did you follow the modules?" answered from the running system. Every line is a
// live probe from /api/system/modules, not a checklist somebody typed: a table
// that must exist, a worker that must be polling, a role gate that must refuse.
// A declared limitation is shown as declared, because a green board that hides
// the office signature would be the least trustworthy screen in the product.
import 'package:flutter/material.dart';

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

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    final SystemReport? r = _report;
    return Scaffold(
      appBar: AppBar(
        title: const Text('Modules & system check'),
        actions: <Widget>[
          IconButton(tooltip: 'Run the checks again', onPressed: _load, icon: const Icon(Icons.refresh)),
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
                              (r?.totals['passed'] ?? 0) >= (r?.totals['checks'] ?? 1) - (r?.totals['declared'] ?? 0)
                                  ? Icons.verified
                                  : Icons.report_problem_outlined,
                              color: Palette.teal,
                            ),
                          ),
                          const SizedBox(width: 12),
                          Expanded(
                            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: <Widget>[
                              Text(
                                '${r?.totals['passed'] ?? 0} of '
                                '${(r?.totals['checks'] ?? 0) - (r?.totals['declared'] ?? 0)} controls passing',
                                style: t.textTheme.titleMedium,
                              ),
                              Text(
                                '${r?.modules.length ?? 0} modules · '
                                '${r?.totals['declared'] ?? 0} declared limitation',
                                style: t.textTheme.bodySmall
                                    ?.copyWith(color: t.colorScheme.outline),
                              ),
                            ]),
                          ),
                        ]),
                      ),
                      const SizedBox(height: 8),
                      Text(
                        'Each line is a live check against this running server, not a list of claims.',
                        style: t.textTheme.bodySmall?.copyWith(color: t.colorScheme.outline),
                      ),
                      const SizedBox(height: 16),
                      for (final ModuleStatus m in r?.modules ?? const <ModuleStatus>[]) ...<Widget>[
                        Padding(
                          padding: const EdgeInsets.only(top: 8, bottom: 6),
                          child: Row(children: <Widget>[
                            Container(
                              padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                              decoration: BoxDecoration(
                                color: Palette.tealDeep,
                                borderRadius: BorderRadius.circular(6),
                              ),
                              child: Text('M${m.id}',
                                  style: const TextStyle(
                                      color: Colors.white, fontSize: 11, fontWeight: FontWeight.w700)),
                            ),
                            const SizedBox(width: 8),
                            Expanded(child: Text(m.title, style: t.textTheme.titleSmall)),
                            Text('${m.passed}/${m.checks.length}',
                                style: t.textTheme.bodySmall?.copyWith(
                                    color: m.passed == m.checks.length
                                        ? Palette.accent
                                        : t.colorScheme.outline)),
                          ]),
                        ),
                        for (final ModuleCheck c in m.checks)
                          Padding(
                            padding: const EdgeInsets.only(bottom: 5, left: 2),
                            child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: <Widget>[
                              Icon(
                                c.declared
                                    ? Icons.info_outline
                                    : c.ok
                                        ? Icons.check_circle
                                        : Icons.cancel_outlined,
                                size: 16,
                                color: c.declared
                                    ? const Color(0xFF8A6D1F)
                                    : c.ok
                                        ? Palette.accent
                                        : t.colorScheme.error,
                              ),
                              const SizedBox(width: 8),
                              Expanded(
                                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: <Widget>[
                                  Text(c.name, style: t.textTheme.bodySmall),
                                  if (c.detail.isNotEmpty)
                                    Text(c.detail,
                                        style: t.textTheme.bodySmall?.copyWith(
                                            fontSize: 11, color: t.colorScheme.outline)),
                                  if (c.probe.isNotEmpty)
                                    Padding(
                                      padding: const EdgeInsets.only(top: 2),
                                      child: Text('probe: ${c.probe}',
                                          style: t.textTheme.bodySmall?.copyWith(
                                              fontSize: 10.5,
                                              fontFamily: 'monospace',
                                              color: t.colorScheme.outline
                                                  .withValues(alpha: 0.85))),
                                    ),
                                ]),
                              ),
                            ]),
                          ),
                        const Divider(height: 22),
                      ],
                      Text(
                        'Generated ${formatWhen(r?.generatedAt)} · '
                        '${r?.durationMs ?? 0} ms for ${r?.totals['checks'] ?? 0} probes',
                        style: t.textTheme.bodySmall?.copyWith(color: t.colorScheme.outline),
                      ),
                    ],
                  ),
                ),
    );
  }
}
