// lib/screens/portal_screen.dart
//
// The patient's side of the clinic. Not a staff screen with a student role: it
// answers the three questions a person actually has — when is my appointment,
// what is the clinic doing about it, and how do I tell them something.
//
// Everything here is scoped by the server to the signed-in student's own patient
// record. Sending a message stores it in the clinic's inbox and raises a task,
// so the reply is a person's, not an automation's.
import 'package:flutter/material.dart';

import '../api/portal_api.dart';
import '../models/portal.dart';
import '../theme/app_theme.dart';
import '../widgets/clinical.dart' show formatDueDate, formatStamp;
import '../widgets/ops.dart';
import '../widgets/ui.dart';

class PortalScreen extends StatefulWidget {
  const PortalScreen({super.key, required this.onSignOut});
  final VoidCallback onSignOut;

  @override
  State<PortalScreen> createState() => _PortalScreenState();
}

class _PortalScreenState extends State<PortalScreen> {
  PortalSummary? _data;
  Object? _error;
  bool _loading = true;
  int _tab = 0;
  int? _busyAppointment;
  bool _sending = false;
  final TextEditingController _composer = TextEditingController();
  final ScrollController _scroll = ScrollController();

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _composer.dispose();
    _scroll.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    setState(() => _loading = true);
    try {
      final PortalSummary s = await PortalApi.instance.summary();
      if (!mounted) return;
      setState(() {
        _data = s;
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

  String _when(String raw) {
    final DateTime? d = DateTime.tryParse(raw.replaceFirst(' ', 'T'));
    if (d == null) return raw;
    return formatWhen(raw);
  }

  String _relative(String raw) {
    final DateTime? d = DateTime.tryParse(raw.replaceFirst(' ', 'T'));
    if (d == null) return '';
    final DateTime now = DateTime.now();
    final int days = DateTime(d.year, d.month, d.day)
        .difference(DateTime(now.year, now.month, now.day))
        .inDays;
    if (days == 0) return 'Today';
    if (days == 1) return 'Tomorrow';
    if (days < 0) return '${-days} days ago';
    return 'in $days days';
  }

  Future<void> _respond(PortalAppointment a, String action) async {
    if (action == 'cancel') {
      final bool? sure = await showDialog<bool>(
        context: context,
        builder: (BuildContext c) => AlertDialog(
          title: const Text('Cancel this appointment?'),
          content: Text('${_when(a.startsAt)} with ${a.provider}. The clinic will be told '
              'and will call you if an earlier slot opens.'),
          actions: <Widget>[
            TextButton(onPressed: () => Navigator.pop(c, false), child: const Text('Keep it')),
            FilledButton(onPressed: () => Navigator.pop(c, true), child: const Text('Cancel it')),
          ],
        ),
      );
      if (sure != true) return;
    }
    setState(() => _busyAppointment = a.id);
    try {
      final String message = await PortalApi.instance.respond(a.id, action);
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(message)));
      await _load();
    } catch (e) {
      if (mounted) showError(context, e);
    } finally {
      if (mounted) setState(() => _busyAppointment = null);
    }
  }

  /// After sending, bring the newest line into view: it is appended at the end.
  void _scrollToLatest() {
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted || !_scroll.hasClients) return;
      _scroll.jumpTo(_scroll.position.maxScrollExtent);
    });
  }

  Future<void> _send() async {
    final String text = _composer.text.trim();
    if (text.isEmpty || _sending) return;
    setState(() => _sending = true);
    try {
      final PortalTimelineEntry saved = await PortalApi.instance.sendMessage(text);
      if (!mounted) return;
      _composer.clear();
      FocusScope.of(context).unfocus();
      setState(() {
        _data = PortalSummary(
          patient: _data!.patient,
          followUps: _data!.followUps,
          appointments: _data!.appointments,
          nextAppointment: _data!.nextAppointment,
          preferredChannel: _data!.preferredChannel,
          optOut: _data!.optOut,
          timeline: <PortalTimelineEntry>[..._data!.timeline, saved],
        );
      });
      _scrollToLatest();
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(
        content: Text('Sent. A staff member will reply during clinic hours.'),
      ));
    } catch (e) {
      if (mounted) showError(context, e);
    } finally {
      if (mounted) setState(() => _sending = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final ThemeData t = Theme.of(context);
    final PortalSummary? s = _data;

    return Scaffold(
      body: _error != null
          ? ErrorView(error: _error!, onRetry: _load)
          : _loading && s == null
              ? const LoadingView()
              : RefreshIndicator(
                  onRefresh: _load,
                  child: CustomScrollView(
                  controller: _scroll,
                  slivers: <Widget>[
                    SliverToBoxAdapter(child: _Header(summary: s!, onSignOut: widget.onSignOut)),
                    SliverToBoxAdapter(child: _nextCard(t, s)),
                    SliverToBoxAdapter(
                      child: Padding(
                        padding: const EdgeInsets.fromLTRB(16, 10, 16, 4),
                        child: SegmentedButton<int>(
                          segments: <ButtonSegment<int>>[
                            ButtonSegment<int>(value: 0, label: Text('My care (${s.followUps.length})')),
                            ButtonSegment<int>(value: 1, label: Text('Messages (${s.timeline.length})')),
                          ],
                          selected: <int>{_tab},
                          onSelectionChanged: (Set<int> v) => setState(() => _tab = v.first),
                        ),
                      ),
                    ),
                    if (_tab == 0) ..._care(t, s) else ..._messages(t, s),
                    const SliverToBoxAdapter(child: SizedBox(height: 28)),
                  ]),
                ),
    );
  }

  // ── the next appointment, with the two answers a patient gives ───────────
  Widget _nextCard(ThemeData t, PortalSummary s) {
    final PortalAppointment? a = s.nextAppointment;
    if (a == null) {
      return Container(
        margin: const EdgeInsets.fromLTRB(16, 4, 16, 4),
        padding: const EdgeInsets.all(16),
        decoration: BoxDecoration(
          color: t.colorScheme.surfaceContainerHighest.withValues(alpha: 0.5),
          borderRadius: BorderRadius.circular(16),
        ),
        child: Row(children: <Widget>[
          Icon(Icons.event_available_outlined, color: t.colorScheme.outline),
          const SizedBox(width: 12),
          Expanded(
            child: Text('No appointment booked. The clinic will contact you when one is scheduled.',
                style: t.textTheme.bodyMedium),
          ),
        ]),
      );
    }
    final bool busy = _busyAppointment == a.id;
    return Container(
      margin: const EdgeInsets.fromLTRB(16, 4, 16, 4),
      padding: const EdgeInsets.all(18),
      decoration: BoxDecoration(
        color: t.cardColor,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: Palette.teal.withValues(alpha: 0.35), width: 1.4),
      ),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: <Widget>[
        Row(children: <Widget>[
          const Icon(Icons.event, size: 18, color: Palette.teal),
          const SizedBox(width: 8),
          Expanded(child: Text('Your next visit', style: t.textTheme.titleSmall)),
          StateDot(state: a.status),
        ]),
        const SizedBox(height: 10),
        Text(_when(a.startsAt), style: t.textTheme.titleLarge?.copyWith(fontWeight: FontWeight.w700)),
        const SizedBox(height: 2),
        Text(
          '${a.provider}${a.location != null ? ' · ${a.location}' : ''} · ${_relative(a.startsAt)}',
          style: t.textTheme.bodySmall?.copyWith(color: t.colorScheme.outline),
        ),
        const SizedBox(height: 14),
        if (a.isConfirmed)
          Row(children: <Widget>[
            const Icon(Icons.check_circle, size: 18, color: Palette.accent),
            const SizedBox(width: 8),
            Expanded(
              child: Text('Confirmed. You do not need to do anything else.',
                  style: t.textTheme.bodySmall),
            ),
          ])
        else
          Row(children: <Widget>[
            Expanded(
              child: FilledButton.icon(
                onPressed: busy ? null : () => _respond(a, 'confirm'),
                icon: busy
                    ? const SizedBox(height: 14, width: 14, child: CircularProgressIndicator(strokeWidth: 2))
                    : const Icon(Icons.check, size: 18),
                label: const Text('I will be there'),
              ),
            ),
            const SizedBox(width: 10),
            Expanded(
              child: OutlinedButton(
                onPressed: busy ? null : () => _respond(a, 'cancel'),
                child: const Text('Cannot make it'),
              ),
            ),
          ]),
      ]),
    );
  }

  // ── care: what the clinic is following up, and how it reaches them ───────
  List<Widget> _care(ThemeData t, PortalSummary s) {
    return <Widget>[
      SliverToBoxAdapter(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(16, 14, 16, 6),
          child: SectionLabel(text: 'Being followed up'),
        ),
      ),
      if (s.followUps.isEmpty)
        SliverToBoxAdapter(
          child: Padding(
            padding: const EdgeInsets.fromLTRB(16, 8, 16, 8),
            child: Text('Nothing is being followed up right now.',
                style: t.textTheme.bodyMedium?.copyWith(color: t.colorScheme.outline)),
          ),
        )
      else
        SliverList(
          delegate: SliverChildBuilderDelegate(
            (BuildContext c, int i) {
              final PortalFollowUp f = s.followUps[i];
              return Container(
                margin: const EdgeInsets.fromLTRB(16, 0, 16, 10),
                padding: const EdgeInsets.all(14),
                decoration: BoxDecoration(
                  color: t.cardColor,
                  borderRadius: BorderRadius.circular(14),
                  border: Border.all(color: t.dividerColor.withValues(alpha: 0.6)),
                ),
                child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: <Widget>[
                  Container(
                    width: 4, height: 38,
                    margin: const EdgeInsets.only(right: 12, top: 2),
                    decoration: BoxDecoration(
                      color: stateColor(f.status),
                      borderRadius: BorderRadius.circular(2),
                    ),
                  ),
                  Expanded(
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: <Widget>[
                      Row(children: <Widget>[
                        Expanded(child: Text(formatDueDate(f.dueDate), style: t.textTheme.titleSmall)),
                        StateDot(state: f.status),
                      ]),
                      const SizedBox(height: 4),
                      Text(f.reason, style: t.textTheme.bodyMedium),
                      const SizedBox(height: 4),
                      Text(_statusSentence(f.status),
                          style: t.textTheme.bodySmall?.copyWith(color: t.colorScheme.outline)),
                    ]),
                  ),
                ]),
              );
            },
            childCount: s.followUps.length,
          ),
        ),
      SliverToBoxAdapter(
        child: Container(
          margin: const EdgeInsets.fromLTRB(16, 6, 16, 4),
          padding: const EdgeInsets.all(14),
          decoration: BoxDecoration(
            color: Palette.teal.withValues(alpha: 0.06),
            borderRadius: BorderRadius.circular(14),
          ),
          child: Row(children: <Widget>[
            Icon(Icons.notifications_active_outlined, size: 18, color: Palette.teal),
            const SizedBox(width: 10),
            Expanded(
              child: Text(
                s.optOut
                    ? 'You have opted out of reminders. The clinic will call you instead.'
                    : 'The clinic reminds you by ${(s.preferredChannel ?? 'sms').toUpperCase()} '
                        'before each visit. If a date does not work, call the office.',
                style: t.textTheme.bodySmall,
              ),
            ),
          ]),
        ),
      ),
    ];
  }

  String _statusSentence(String status) => switch (status) {
    'scheduled' => 'The clinic will remind you before the date.',
    'reminded' => 'The clinic has been in touch about this.',
    'closed' => 'This one is complete.',
    _ => '',
  };

  // ── messages: what the clinic said, and what the patient says back ────────
  List<Widget> _messages(ThemeData t, PortalSummary s) {
    return <Widget>[
      SliverToBoxAdapter(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(16, 14, 16, 6),
          child: SectionLabel(text: 'Conversation with the clinic'),
        ),
      ),
      if (s.timeline.isEmpty)
        SliverToBoxAdapter(
          child: Padding(
            padding: const EdgeInsets.fromLTRB(16, 8, 16, 8),
            child: Text('No messages yet. Anything you send here goes to the clinic desk.',
                style: t.textTheme.bodyMedium?.copyWith(color: t.colorScheme.outline)),
          ),
        )
      else
        SliverList(
          delegate: SliverChildBuilderDelegate(
            (BuildContext c, int i) => _bubble(t, s.timeline[i]),
            childCount: s.timeline.length,
          ),
        ),
      SliverToBoxAdapter(child: _composerCard(t)),
      const SliverToBoxAdapter(child: SizedBox(height: 8)),
    ];
  }

  Widget _bubble(ThemeData t, PortalTimelineEntry e) {
    final bool mine = !e.fromClinic;
    return Align(
      alignment: mine ? Alignment.centerRight : Alignment.centerLeft,
      child: Container(
        margin: EdgeInsets.fromLTRB(mine ? 60 : 16, 0, mine ? 16 : 60, 10),
        padding: const EdgeInsets.fromLTRB(14, 10, 14, 10),
        decoration: BoxDecoration(
          color: mine ? Palette.teal.withValues(alpha: 0.10) : t.cardColor,
          borderRadius: BorderRadius.only(
            topLeft: const Radius.circular(14),
            topRight: const Radius.circular(14),
            bottomLeft: Radius.circular(mine ? 14 : 4),
            bottomRight: Radius.circular(mine ? 4 : 14),
          ),
          border: Border.all(
            color: mine ? Palette.teal.withValues(alpha: 0.30) : t.dividerColor.withValues(alpha: 0.6),
          ),
        ),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: <Widget>[
          Text(mine ? 'You' : 'Clinic', style: t.textTheme.labelSmall?.copyWith(
              color: mine ? Palette.teal : t.colorScheme.outline, fontWeight: FontWeight.w700)),
          const SizedBox(height: 4),
          Text(e.body, style: t.textTheme.bodyMedium),
          const SizedBox(height: 4),
          Text(
            '${formatStamp(e.at)}'
            '${mine ? (e.status == 'waiting' ? ' · waiting for a reply' : ' · answered') : (e.status == 'delivered' ? ' · delivered' : ' · ${e.status}')}',
            style: t.textTheme.bodySmall?.copyWith(fontSize: 11, color: t.colorScheme.outline),
          ),
        ]),
      ),
    );
  }

  Widget _composerCard(ThemeData t) {
    return Container(
      margin: const EdgeInsets.fromLTRB(16, 6, 16, 0),
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: t.cardColor,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: t.dividerColor.withValues(alpha: 0.7)),
      ),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: <Widget>[
        Text('Write to the clinic', style: t.textTheme.titleSmall),
        const SizedBox(height: 4),
        Text('A staff member reads this during clinic hours. For anything urgent, call the office.',
            style: t.textTheme.bodySmall?.copyWith(color: t.colorScheme.outline)),
        const SizedBox(height: 10),
        TextField(
          controller: _composer,
          maxLines: 3,
          minLines: 2,
          textCapitalization: TextCapitalization.sentences,
          decoration: const InputDecoration(
            hintText: 'For example: I have a fever since last night — should I still come?',
            border: OutlineInputBorder(),
          ),
        ),
        const SizedBox(height: 10),
        // Not a Row: this theme gives FilledButton a minimum width of infinity, and
        // a Row hands a non-flex child unbounded width — the label then squeezed to
        // one character per line and the button left the screen.
        Text('Never used for emergencies.',
            style: t.textTheme.bodySmall?.copyWith(color: t.colorScheme.outline)),
        const SizedBox(height: 8),
        SizedBox(
          width: double.infinity,
          child: FilledButton.icon(
            onPressed: _sending ? null : _send,
            icon: _sending
                ? const SizedBox(height: 14, width: 14, child: CircularProgressIndicator(strokeWidth: 2))
                : const Icon(Icons.send, size: 18),
            label: const Text('Send to the clinic'),
          ),
        ),
      ]),
    );
  }
}

class _Header extends StatelessWidget {
  const _Header({required this.summary, required this.onSignOut});
  final PortalSummary summary;
  final VoidCallback onSignOut;

  @override
  Widget build(BuildContext context) {
    final ThemeData t = Theme.of(context);
    final PortalPatient p = summary.patient;
    final String initials = p.name
        .trim()
        .split(RegExp(r'\s+'))
        .where((String w) => w.isNotEmpty)
        .take(2)
        .map((String w) => w[0].toUpperCase())
        .join();
    return Container(
      width: double.infinity,
      padding: EdgeInsets.fromLTRB(20, MediaQuery.of(context).padding.top + 18, 12, 22),
      decoration: const BoxDecoration(
        gradient: LinearGradient(
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
          colors: <Color>[Palette.teal, Palette.tealDeep],
        ),
      ),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: <Widget>[
        Row(children: <Widget>[
          CircleAvatar(
            radius: 22,
            backgroundColor: Colors.white.withValues(alpha: 0.18),
            child: Text(initials,
                style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w700)),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: <Widget>[
              Text('Hello, ${p.name.split(' ').last}',
                  style: t.textTheme.titleMedium?.copyWith(color: Colors.white)),
              Text('${p.category == 'employee' ? 'Employee' : 'Student'} · ${p.id}',
                  style: const TextStyle(color: Colors.white70, fontSize: 12)),
            ]),
          ),
          IconButton(
            tooltip: 'Sign out',
            onPressed: onSignOut,
            icon: const Icon(Icons.logout, color: Colors.white70),
          ),
        ]),
        const SizedBox(height: 14),
        const Text('Clinic follow-up reminders',
            style: TextStyle(color: Colors.white, fontSize: 18, fontWeight: FontWeight.w700)),
        const SizedBox(height: 2),
        const Text('Your appointments, your follow-ups, and a way to reach the clinic.',
            style: TextStyle(color: Colors.white70, fontSize: 12.5)),
      ]),
    );
  }
}
