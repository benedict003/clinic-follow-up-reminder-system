// lib/screens/clinic_today_screen.dart
//
// The screen a clinic opens first. Not a register and not a report: today's
// appointments, who has confirmed, what the automation is doing, and the two
// actions a front desk actually takes — book someone in, or cancel a slot.
import 'package:flutter/material.dart';

import '../api/clinic_api.dart';
import '../api/clinical_api.dart';
import '../api/ops_api.dart';
import '../models/clinical.dart';
import '../models/ops.dart';
import '../widgets/ops.dart';
import '../widgets/ui.dart';

class ClinicTodayScreen extends StatefulWidget {
  const ClinicTodayScreen({super.key});

  @override
  State<ClinicTodayScreen> createState() => _ClinicTodayScreenState();
}

class _ClinicTodayScreenState extends State<ClinicTodayScreen> {
  OpsOverview? _overview;
  List<Appointment> _appointments = const <Appointment>[];
  Object? _error;
  bool _loading = true;
  String _scope = 'today';

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() => _loading = true);
    try {
      final DateTime now = DateTime.now();
      final String day = '${now.year.toString().padLeft(4, '0')}-'
          '${now.month.toString().padLeft(2, '0')}-${now.day.toString().padLeft(2, '0')}';
      final String from = _scope == 'today' ? '$day 00:00' : day;
      final String to = _scope == 'today'
          ? '$day 23:59'
          : () {
              final DateTime d = now.add(const Duration(days: 30));
              return '${d.year}-${d.month.toString().padLeft(2, '0')}-${d.day.toString().padLeft(2, '0')} 23:59';
            }();
      final results = await Future.wait(<Future<Object>>[
        OpsApi.instance.overview(),
        OpsApi.instance.appointments(from: from, to: to),
      ]);
      if (!mounted) return;
      setState(() {
        _overview = results[0] as OpsOverview;
        _appointments = (results[1] as List<Appointment>);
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

  Future<void> _cancel(Appointment a) async {
    final TextEditingController reason = TextEditingController();
    final bool? ok = await showDialog<bool>(
      context: context,
      builder: (BuildContext c) => AlertDialog(
        title: Text('Cancel ${a.patientName}?'),
        content: TextField(
          controller: reason,
          decoration: const InputDecoration(labelText: 'Reason (optional)'),
        ),
        actions: <Widget>[
          TextButton(onPressed: () => Navigator.pop(c, false), child: const Text('Keep it')),
          FilledButton(onPressed: () => Navigator.pop(c, true), child: const Text('Cancel slot')),
        ],
      ),
    );
    if (ok != true) return;
    try {
      await OpsApi.instance.cancel(a.id, reason.text);
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Slot released. The waitlist has been offered it.')),
      );
      await _load();
    } catch (e) {
      if (mounted) showError(context, e);
    }
  }

  @override
  Widget build(BuildContext context) {
    final OpsOverview? o = _overview;
    final t = Theme.of(context);
    return Scaffold(
      appBar: null,
      floatingActionButton: FloatingActionButton.extended(
        onPressed: _bookSheet,
        icon: const Icon(Icons.add),
        label: const Text('Book'),
      ),
      body: _error != null
          ? ErrorView(error: _error!, onRetry: _load)
          : _loading && o == null
              ? const LoadingView()
              : RefreshIndicator(
                  onRefresh: _load,
                  child: ListView(
                    padding: const EdgeInsets.fromLTRB(16, 12, 16, 90),
                    children: <Widget>[
                      Row(children: <Widget>[
                        Expanded(
                          child: Text('Good day, ${ClinicApi.instance.displayName}',
                              style: t.textTheme.titleMedium),
                        ),
                        IconButton(
                            tooltip: 'Refresh',
                            onPressed: _load,
                            icon: const Icon(Icons.refresh)),
                      ]),
                      Text(formatWhen(DateTime.now().toString().replaceFirst('T', ' ')),
                          style: t.textTheme.bodySmall?.copyWith(color: t.colorScheme.outline)),
                      const SizedBox(height: 14),
                      Row(children: <Widget>[
                        OpsStat(value: '${o?.today ?? 0}', label: 'today'),
                        const SizedBox(width: 8),
                        OpsStat(value: '${o?.unconfirmed ?? 0}', label: 'unconfirmed', tone: const Color(0xFF8A6D1F)),
                        const SizedBox(width: 8),
                        OpsStat(value: '${o?.queued ?? 0}', label: 'queued', tone: const Color(0xFF2F6FBF)),
                      ]),
                      const SizedBox(height: 8),
                      Row(children: <Widget>[
                        OpsStat(value: '${o?.deliveredToday ?? 0}', label: 'delivered'),
                        const SizedBox(width: 8),
                        OpsStat(value: '${o?.openTasks ?? 0}', label: 'open tasks',
                            tone: const Color(0xFFB3261E)),
                        const SizedBox(width: 8),
                        OpsStat(value: '${o?.unhandledReplies ?? 0}', label: 'replies',
                            tone: const Color(0xFF5B4B8A)),
                      ]),
                      const SizedBox(height: 20),
                      Row(children: <Widget>[
                        Expanded(
                          child: SectionLabel(
                              text: _scope == 'today' ? "Today's appointments" : 'Next 30 days'),
                        ),
                        const SizedBox(width: 10),
                        SegmentedButton<String>(
                          style: const ButtonStyle(visualDensity: VisualDensity.compact),
                          segments: const <ButtonSegment<String>>[
                            ButtonSegment<String>(value: 'today', label: Text('Today')),
                            ButtonSegment<String>(value: 'ahead', label: Text('Ahead')),
                          ],
                          selected: <String>{_scope},
                          onSelectionChanged: (Set<String> v) {
                            setState(() => _scope = v.first);
                            _load();
                          },
                        ),
                      ]),
                      if (_appointments.isEmpty)
                        Padding(
                          padding: const EdgeInsets.symmetric(vertical: 28),
                          child: Text(
                            _scope == 'today'
                                ? 'Nothing booked for today. Book a visit to start the reminders.'
                                : 'Nothing booked in the next thirty days.',
                            textAlign: TextAlign.center,
                            style: t.textTheme.bodyMedium?.copyWith(color: t.colorScheme.outline),
                          ),
                        )
                      else
                        for (final Appointment a in _appointments)
                          OpsCard(
                            title: a.patientName,
                            subtitle: '${formatWhen(a.startsAt)} · ${a.provider}'
                                '${a.location != null ? ' · ${a.location}' : ''}',
                            state: a.status,
                            meta: '${a.kind.replaceAll('_', ' ')} · ${a.channel.toUpperCase()}'
                                ' · ${relativeDay(a.startsAt)}',
                            trailing: a.isOpen
                                ? PopupMenuButton<String>(
                                    onSelected: (String v) {
                                      if (v == 'cancel') _cancel(a);
                                    },
                                    itemBuilder: (_) => const <PopupMenuEntry<String>>[
                                      PopupMenuItem<String>(value: 'cancel', child: Text('Cancel slot')),
                                    ],
                                  )
                                : null,
                          ),
                    ],
                  ),
                ),
    );
  }

  Future<void> _bookSheet() async {
    final TextEditingController patient = TextEditingController(text: '2026-00001');
    final TextEditingController provider = TextEditingController(text: 'Dr. Cruz');
    final TextEditingController location = TextEditingController(text: 'Room 3');
    String kind = 'visit';
    String channel = 'sms';
    DateTime when = DateTime.now().add(const Duration(days: 10));
    String time = '09:30';
    List<ClinicalPatient> register = const <ClinicalPatient>[];

    try {
      register = await ClinicalApi.instance.patients();
    } catch (_) { /* the sheet still works with a typed id */ }

    if (!mounted) return;
    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      builder: (BuildContext c) {
        return StatefulBuilder(builder: (BuildContext c, StateSetter setSheet) {
          final t = Theme.of(c);
          return Padding(
            padding: EdgeInsets.only(
              left: 20, right: 20, top: 20,
              bottom: MediaQuery.of(c).viewInsets.bottom + 20,
            ),
            child: SingleChildScrollView(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                mainAxisSize: MainAxisSize.min,
                children: <Widget>[
                  Text('Book an appointment', style: t.textTheme.titleMedium),
                  const SizedBox(height: 4),
                  Text('The reminders are planned the moment you save.',
                      style: t.textTheme.bodySmall?.copyWith(color: t.colorScheme.outline)),
                  const SizedBox(height: 14),
                  DropdownButtonFormField<String>(
                    value: patient.text,
                    decoration: const InputDecoration(labelText: 'Patient', border: OutlineInputBorder()),
                    items: register.isEmpty
                        ? <DropdownMenuItem<String>>[DropdownMenuItem<String>(value: patient.text, child: Text(patient.text))]
                        : register
                            .map((ClinicalPatient p) => DropdownMenuItem<String>(
                                value: p.id, child: Text('${p.name} · ${p.id}')))
                            .toList(),
                    onChanged: (String? v) => setSheet(() => patient.text = v ?? patient.text),
                  ),
                  const SizedBox(height: 10),
                  TextField(
                    controller: provider,
                    decoration: const InputDecoration(labelText: 'Provider', border: OutlineInputBorder()),
                  ),
                  const SizedBox(height: 10),
                  Row(children: <Widget>[
                    Expanded(
                      child: DropdownButtonFormField<String>(
                        value: kind,
                        decoration: const InputDecoration(labelText: 'Kind', border: OutlineInputBorder()),
                        items: const <DropdownMenuItem<String>>[
                          DropdownMenuItem<String>(value: 'visit', child: Text('Visit')),
                          DropdownMenuItem<String>(value: 'recall', child: Text('Recall')),
                          DropdownMenuItem<String>(value: 'post_visit', child: Text('Post-visit')),
                        ],
                        onChanged: (String? v) => setSheet(() => kind = v ?? kind),
                      ),
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      child: DropdownButtonFormField<String>(
                        value: channel,
                        decoration: const InputDecoration(labelText: 'Channel', border: OutlineInputBorder()),
                        items: const <DropdownMenuItem<String>>[
                          DropdownMenuItem<String>(value: 'sms', child: Text('SMS')),
                          DropdownMenuItem<String>(value: 'whatsapp', child: Text('Messaging')),
                          DropdownMenuItem<String>(value: 'email', child: Text('Email')),
                          DropdownMenuItem<String>(value: 'voice', child: Text('Voice')),
                        ],
                        onChanged: (String? v) => setSheet(() => channel = v ?? channel),
                      ),
                    ),
                  ]),
                  const SizedBox(height: 10),
                  Row(children: <Widget>[
                    Expanded(
                      child: OutlinedButton.icon(
                        icon: const Icon(Icons.event),
                        label: Text('${when.year}-${when.month.toString().padLeft(2, '0')}-'
                            '${when.day.toString().padLeft(2, '0')}'),
                        onPressed: () async {
                          final DateTime? picked = await showDatePicker(
                            context: c, initialDate: when,
                            firstDate: DateTime.now().subtract(const Duration(days: 30)),
                            lastDate: DateTime.now().add(const Duration(days: 365)),
                          );
                          if (picked != null) setSheet(() => when = picked);
                        },
                      ),
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      child: OutlinedButton.icon(
                        icon: const Icon(Icons.schedule),
                        label: Text(time),
                        onPressed: () async {
                          final TimeOfDay? picked =
                              await showTimePicker(context: c, initialTime: const TimeOfDay(hour: 9, minute: 30));
                          if (picked != null) {
                            setSheet(() => time =
                                '${picked.hour.toString().padLeft(2, '0')}:${picked.minute.toString().padLeft(2, '0')}');
                          }
                        },
                      ),
                    ),
                  ]),
                  const SizedBox(height: 10),
                  TextField(
                    controller: location,
                    decoration: const InputDecoration(labelText: 'Location', border: OutlineInputBorder()),
                  ),
                  const SizedBox(height: 16),
                  FilledButton.icon(
                    icon: const Icon(Icons.send),
                    label: const Text('Book and plan reminders'),
                    onPressed: () async {
                      Navigator.pop(c);
                      final String day = '${when.year}-${when.month.toString().padLeft(2, '0')}-'
                          '${when.day.toString().padLeft(2, '0')}';
                      try {
                        final (Appointment a, int queued) = await OpsApi.instance.book(
                          patientId: patient.text.trim(),
                          startsAt: '$day $time',
                          provider: provider.text.trim(),
                          kind: kind,
                          channel: channel,
                          location: location.text,
                        );
                        if (!mounted) return;
                        ScaffoldMessenger.of(context).showSnackBar(SnackBar(
                          content: Text(queued == 0
                              ? 'Booked ${a.patientName}. No reminders planned — check the channel address or the opt-out.'
                              : 'Booked ${a.patientName}. $queued reminder${queued == 1 ? '' : 's'} planned.'),
                        ));
                        await _load();
                      } catch (e) {
                        if (mounted) showError(context, e);
                      }
                    },
                  ),
                ],
              ),
            ),
          );
        });
      },
    );
  }
}
