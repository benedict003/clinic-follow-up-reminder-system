// lib/screens/tasks_screen.dart
//
// The queue a person actually works. Two kinds live here and they must never be
// confused: a front-desk task (call somebody, release a slot) and a clinical
// handoff (a patient reported a symptom). The clinical ones are marked, sorted
// first, and cannot be closed with a shrug.
import 'package:flutter/material.dart';

import '../api/ops_api.dart';
import '../models/ops.dart';
import '../widgets/ops.dart';
import '../widgets/ui.dart';

class TasksScreen extends StatefulWidget {
  const TasksScreen({super.key});

  @override
  State<TasksScreen> createState() => _TasksScreenState();
}

class _TasksScreenState extends State<TasksScreen> {
  String _role = 'all';
  List<OpsTask> _tasks = const <OpsTask>[];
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
      final List<OpsTask> rows =
          await OpsApi.instance.tasks(role: _role == 'all' ? null : _role);
      if (!mounted) return;
      setState(() {
        _tasks = rows;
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

  Future<void> _resolve(OpsTask task) async {
    final TextEditingController note = TextEditingController();
    final bool? ok = await showDialog<bool>(
      context: context,
      builder: (BuildContext c) => AlertDialog(
        title: Text(task.title),
        content: Column(mainAxisSize: MainAxisSize.min, children: <Widget>[
          if (task.detail != null)
            Align(
              alignment: Alignment.centerLeft,
              child: Text(task.detail!, style: Theme.of(c).textTheme.bodySmall),
            ),
          const SizedBox(height: 12),
          TextField(
            controller: note,
            maxLines: 2,
            decoration: const InputDecoration(
              labelText: 'What did you do?',
              helperText: 'Recorded on the task, so the next person knows.',
              border: OutlineInputBorder(),
            ),
          ),
        ]),
        actions: <Widget>[
          TextButton(onPressed: () => Navigator.pop(c, false), child: const Text('Not now')),
          FilledButton(onPressed: () => Navigator.pop(c, true), child: const Text('Close task')),
        ],
      ),
    );
    if (ok != true) return;
    try {
      await OpsApi.instance.resolveTask(task.id, note.text.trim());
      await _load();
    } catch (e) {
      if (mounted) showError(context, e);
    }
  }

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    final List<OpsTask> sorted = <OpsTask>[..._tasks]..sort((OpsTask a, OpsTask b) {
        if (a.isClinical == b.isClinical) return b.id.compareTo(a.id);
        return a.isClinical ? -1 : 1;
      });
    final int clinical = _tasks.where((OpsTask x) => x.isClinical).length;

    return Scaffold(
      appBar: null,
      body: _error != null
          ? ErrorView(error: _error!, onRetry: _load)
          : Column(children: <Widget>[
              Padding(
                padding: const EdgeInsets.fromLTRB(16, 12, 16, 6),
                child: Row(children: <Widget>[
                  OpsStat(value: '${_tasks.length}', label: 'open'),
                  const SizedBox(width: 8),
                  OpsStat(value: '$clinical', label: 'clinical', tone: const Color(0xFFB3261E)),
                ]),
              ),
              SizedBox(
                height: 44,
                child: ListView(
                  scrollDirection: Axis.horizontal,
                  padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 4),
                  children: <String>['all', 'front_desk', 'nurse', 'doctor']
                      .map((String r) => Padding(
                            padding: const EdgeInsets.only(right: 8),
                            child: ChoiceChip(
                              label: Text(r == 'all' ? 'Everyone' : r.replaceAll('_', ' ')),
                              selected: _role == r,
                              onSelected: (_) {
                                setState(() => _role = r);
                                _load();
                              },
                            ),
                          ))
                      .toList(),
                ),
              ),
              Expanded(
                child: _loading && _tasks.isEmpty
                    ? const LoadingView()
                    : RefreshIndicator(
                        onRefresh: _load,
                        child: ListView(
                          padding: const EdgeInsets.fromLTRB(16, 8, 16, 24),
                          children: <Widget>[
                            if (sorted.isEmpty)
                              Padding(
                                padding: const EdgeInsets.only(top: 60),
                                child: Text(
                                  'Nothing needs a person right now.\nA message that bounces or an '
                                  'appointment that stays unconfirmed will appear here.',
                                  textAlign: TextAlign.center,
                                  style: t.textTheme.bodyMedium?.copyWith(color: t.colorScheme.outline),
                                ),
                              ),
                            for (final OpsTask task in sorted)
                              Container(
                                margin: const EdgeInsets.only(bottom: 10),
                                padding: const EdgeInsets.fromLTRB(14, 12, 8, 12),
                                decoration: BoxDecoration(
                                  color: t.cardColor,
                                  borderRadius: BorderRadius.circular(14),
                                  border: Border.all(
                                    color: task.isClinical
                                        ? const Color(0xFFB3261E).withValues(alpha: 0.45)
                                        : t.dividerColor.withValues(alpha: 0.6),
                                    width: task.isClinical ? 1.4 : 1,
                                  ),
                                ),
                                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: <Widget>[
                                  Row(children: <Widget>[
                                    if (task.isClinical) ...<Widget>[
                                      const Icon(Icons.medical_services_outlined,
                                          size: 17, color: Color(0xFFB3261E)),
                                      const SizedBox(width: 6),
                                    ],
                                    Expanded(child: Text(task.title, style: t.textTheme.titleSmall)),
                                    StateDot(state: 'open', label: task.kind.replaceAll('_', ' ')),
                                  ]),
                                  if (task.detail != null) ...<Widget>[
                                    const SizedBox(height: 6),
                                    Text(task.detail!, style: t.textTheme.bodySmall),
                                  ],
                                  const SizedBox(height: 4),
                                  Row(children: <Widget>[
                                    Expanded(
                                      child: Text(
                                        'for ${task.role.replaceAll('_', ' ')} · ${formatWhen(task.createdAt)}',
                                        style: t.textTheme.bodySmall
                                            ?.copyWith(color: t.colorScheme.outline),
                                      ),
                                    ),
                                    TextButton.icon(
                                      onPressed: () => _resolve(task),
                                      icon: const Icon(Icons.check, size: 18),
                                      label: const Text('Close'),
                                    ),
                                  ]),
                                ]),
                              ),
                          ],
                        ),
                      ),
              ),
            ]),
    );
  }
}
