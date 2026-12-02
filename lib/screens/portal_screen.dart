// lib/screens/portal_screen.dart
//
// The student's whole view of the system: what the clinic has scheduled, nothing
// else. One screen on purpose — a patient who has to learn a navigation bar to
// read a date is being asked the wrong question.
//
// Read-only. There is no confirm button because a self-service change would need
// its own abuse analysis; the screen says who to call instead, which is what a
// real clinic does.
import 'package:flutter/material.dart';

import '../api/portal_api.dart';
import '../models/portal.dart';
import '../theme/app_theme.dart';
import '../widgets/clinical.dart' show formatDueDate, formatStamp;
import '../widgets/ui.dart';

class PortalScreen extends StatefulWidget {
  const PortalScreen({super.key, required this.onSignOut});
  final VoidCallback onSignOut;

  @override
  State<PortalScreen> createState() => _PortalScreenState();
}

class _PortalScreenState extends State<PortalScreen> {
  PortalOverview? _data;
  Object? _error;
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final PortalOverview data = await PortalApi.instance.overview();
      if (!mounted) return;
      setState(() {
        _data = data;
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

  /// 'Today' / 'in 5 days' / '3 days ago', so the date means something at a
  /// glance without the reader doing calendar arithmetic.
  String _when(String ymd) {
    final DateTime? d = DateTime.tryParse(ymd.length >= 10 ? ymd.substring(0, 10) : ymd);
    if (d == null) return '';
    final DateTime today = DateTime.now();
    final int days = DateTime(d.year, d.month, d.day)
        .difference(DateTime(today.year, today.month, today.day))
        .inDays;
    if (days == 0) return 'Today';
    if (days == 1) return 'Tomorrow';
    if (days > 0) return 'In $days days';
    if (days == -1) return 'Yesterday';
    return '${-days} days ago';
  }

  String _statusLabel(String status) => switch (status) {
    'scheduled' => 'Scheduled',
    'reminded' => 'Reminder sent',
    'closed' => 'Completed',
    _ => status,
  };

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    final PortalOverview? data = _data;

    Widget body;
    if (_loading && data == null) {
      body = const LoadingView();
    } else if (_error != null) {
      body = ErrorView(error: _error!, onRetry: _load);
    } else if (data == null || data.followUps.isEmpty) {
      body = const EmptyView(
        message: 'Nothing is scheduled for you right now. If the clinic asked you '
            'to come back, call the office and they will add it.',
        icon: Icons.event_available_outlined,
      );
    } else {
      body = RefreshIndicator(
        onRefresh: _load,
        child: ListView(
          padding: const EdgeInsets.fromLTRB(16, 16, 16, 32),
          children: <Widget>[
            _Header(patient: data.patient, count: data.followUps.length),
            const SizedBox(height: 12),
            for (final PortalFollowUp f in data.followUps) ...<Widget>[
              _FollowUpCard(
                followUp: f,
                when: _when(f.dueDate),
                statusLabel: _statusLabel(f.status),
              ),
              const SizedBox(height: 10),
            ],
            const SizedBox(height: 8),
            Text(
              'Only clinic staff can change a follow-up. If a date does not work, '
              'call the clinic office.',
              textAlign: TextAlign.center,
              style: t.textTheme.bodySmall?.copyWith(color: t.colorScheme.outline),
            ),
          ],
        ),
      );
    }

    return Scaffold(
      appBar: AppBar(
        title: const Text('My follow-ups'),
        actions: <Widget>[
          IconButton(
            tooltip: 'Sign out',
            onPressed: widget.onSignOut,
            icon: const Icon(Icons.logout),
          ),
        ],
      ),
      body: body,
    );
  }
}

class _Header extends StatelessWidget {
  const _Header({required this.patient, required this.count});
  final PortalPatient patient;
  final int count;

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    final String category = patient.category == 'employee' ? 'Employee' : 'Student';
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: Palette.teal.withValues(alpha: 0.08),
        borderRadius: BorderRadius.circular(14),
      ),
      child: Row(
        children: <Widget>[
          CircleAvatar(
            radius: 22,
            backgroundColor: Palette.teal.withValues(alpha: 0.18),
            child: const Icon(Icons.person_outline, color: Palette.teal),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: <Widget>[
                Text(patient.name, style: t.textTheme.titleMedium),
                Text('$category · ${patient.id}',
                    style: t.textTheme.bodySmall?.copyWith(color: t.colorScheme.outline)),
              ],
            ),
          ),
          Text('$count', style: t.textTheme.headlineSmall?.copyWith(color: Palette.teal)),
        ],
      ),
    );
  }
}

class _FollowUpCard extends StatelessWidget {
  const _FollowUpCard({
    required this.followUp,
    required this.when,
    required this.statusLabel,
  });

  final PortalFollowUp followUp;
  final String when;
  final String statusLabel;

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    final bool upcoming = followUp.awaiting;
    return Card(
      elevation: 0,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(14),
        side: BorderSide(color: t.dividerColor.withValues(alpha: 0.5)),
      ),
      child: Padding(
        padding: const EdgeInsets.all(14),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: <Widget>[
            Row(
              children: <Widget>[
                Icon(upcoming ? Icons.schedule : Icons.notifications_active,
                    size: 20, color: upcoming ? t.colorScheme.outline : Palette.teal),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(formatDueDate(followUp.dueDate),
                      style: t.textTheme.titleSmall),
                ),
                StatusChip(status: followUp.status),
              ],
            ),
            const SizedBox(height: 8),
            Text(followUp.reason, style: t.textTheme.bodyMedium),
            const SizedBox(height: 6),
            Text(
              <String>[
                if (when.isNotEmpty) when,
                statusLabel,
                if (followUp.lastContactAt != null)
                  'last contact ${formatStamp(followUp.lastContactAt)}',
              ].join(' · '),
              style: t.textTheme.bodySmall?.copyWith(color: t.colorScheme.outline),
            ),
          ],
        ),
      ),
    );
  }
}
