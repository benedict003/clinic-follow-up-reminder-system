// lib/screens/messages_screen.dart
//
// The outbox and the replies, side by side, because they are one conversation.
// A message that bounced and a patient who answered are the two things a clinic
// must see before it rings anybody.
import 'package:flutter/material.dart';

import '../api/ops_api.dart';
import '../models/ops.dart';
import '../widgets/ops.dart';
import '../widgets/ui.dart';

class MessagesScreen extends StatefulWidget {
  const MessagesScreen({super.key});

  @override
  State<MessagesScreen> createState() => _MessagesScreenState();
}

class _MessagesScreenState extends State<MessagesScreen> {
  int _tab = 0;
  String _status = 'all';
  List<OpsMessage> _messages = const <OpsMessage>[];
  List<OpsReply> _replies = const <OpsReply>[];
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
      final results = await Future.wait(<Future<Object>>[
        OpsApi.instance.messages(status: _status == 'all' ? null : _status),
        OpsApi.instance.replies(),
      ]);
      if (!mounted) return;
      setState(() {
        _messages = results[0] as List<OpsMessage>;
        _replies = results[1] as List<OpsReply>;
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

  Color _actionTone(String action) => switch (action) {
    'confirm' => const Color(0xFF2E7D32),
    'cancel' => const Color(0xFFB3261E),
    'symptom' => const Color(0xFF8A1C1C),
    'question' => const Color(0xFF7A5B00),
    'reschedule' => const Color(0xFF2F6FBF),
    _ => const Color(0xFF5B6B69),
  };

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    return Scaffold(
      appBar: null,
      body: _error != null
          ? ErrorView(error: _error!, onRetry: _load)
          : Column(children: <Widget>[
              Padding(
                padding: const EdgeInsets.fromLTRB(16, 10, 16, 2),
                child: SegmentedButton<int>(
                  segments: <ButtonSegment<int>>[
                    ButtonSegment<int>(value: 0, label: Text('Outbox (${_messages.length})')),
                    ButtonSegment<int>(value: 1, label: Text('Replies (${_replies.length})')),
                  ],
                  selected: <int>{_tab},
                  onSelectionChanged: (Set<int> v) => setState(() => _tab = v.first),
                ),
              ),
              if (_tab == 0)
                SizedBox(
                  height: 44,
                  child: ListView(
                    scrollDirection: Axis.horizontal,
                    padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 6),
                    children: <String>['all', 'queued', 'sent', 'delivered', 'bounced', 'cancelled']
                        .map((String s) => Padding(
                              padding: const EdgeInsets.only(right: 8),
                              child: ChoiceChip(
                                label: Text(s),
                                selected: _status == s,
                                onSelected: (_) {
                                  setState(() => _status = s);
                                  _load();
                                },
                              ),
                            ))
                        .toList(),
                  ),
                ),
              Expanded(
                child: _loading && _messages.isEmpty
                    ? const LoadingView()
                    : RefreshIndicator(
                        onRefresh: _load,
                        child: _tab == 0 ? _outbox(t) : _inbox(t),
                      ),
              ),
            ]),
    );
  }

  Widget _outbox(ThemeData t) {
    if (_messages.isEmpty) {
      return ListView(padding: const EdgeInsets.all(24), children: const <Widget>[
        SizedBox(height: 60),
        Text('No messages yet. Book an appointment and the reminders plan themselves.',
            textAlign: TextAlign.center),
      ]);
    }
    return ListView.builder(
      padding: const EdgeInsets.fromLTRB(16, 8, 16, 24),
      itemCount: _messages.length,
      itemBuilder: (BuildContext c, int i) {
        final OpsMessage m = _messages[i];
        return OpsCard(
          title: '${m.patientName} · ${m.templateKey}',
          subtitle: '${m.channel.toUpperCase()} · due ${formatWhen(m.dueAt)}',
          state: m.status,
          meta: m.status == 'delivered'
              ? 'delivered ${formatWhen(m.deliveredAt)}'
              : m.status == 'bounced'
                  ? 'the provider accepted it and then reported a bounce'
                  : m.providerMessageId == null
                      ? m.body
                      : 'provider id ${m.providerMessageId}',
        );
      },
    );
  }

  Widget _inbox(ThemeData t) {
    if (_replies.isEmpty) {
      return ListView(padding: const EdgeInsets.all(24), children: const <Widget>[
        SizedBox(height: 60),
        Text('No replies yet. A patient who answers C, X, R or reports a symptom appears here.',
            textAlign: TextAlign.center),
      ]);
    }
    return ListView.builder(
      padding: const EdgeInsets.fromLTRB(16, 8, 16, 24),
      itemCount: _replies.length,
      itemBuilder: (BuildContext c, int i) {
        final OpsReply r = _replies[i];
        final Color tone = _actionTone(r.action);
        return Container(
          margin: const EdgeInsets.only(bottom: 10),
          padding: const EdgeInsets.all(14),
          decoration: BoxDecoration(
            color: t.cardColor,
            borderRadius: BorderRadius.circular(14),
            border: Border.all(color: tone.withValues(alpha: 0.35)),
          ),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: <Widget>[
            Row(children: <Widget>[
              Expanded(child: Text(r.patientName, style: t.textTheme.titleSmall)),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 3),
                decoration: BoxDecoration(
                  color: tone.withValues(alpha: 0.12),
                  borderRadius: BorderRadius.circular(20),
                ),
                child: Text(r.action,
                    style: TextStyle(color: tone, fontSize: 11.5, fontWeight: FontWeight.w700)),
              ),
            ]),
            const SizedBox(height: 6),
            Text('"${r.body}"', style: t.textTheme.bodyMedium),
            const SizedBox(height: 6),
            Text(
              '${r.channel.toUpperCase()} · ${formatWhen(r.createdAt)}'
              '${r.handled ? ' · handled' : ' · awaiting a person'}',
              style: t.textTheme.bodySmall?.copyWith(color: t.colorScheme.outline),
            ),
          ]),
        );
      },
    );
  }
}
