// lib/widgets/ops.dart
//
// Shared pieces of the clinic console. One visual grammar so a nurse reads the
// same colour and shape everywhere: a state is a dot and a word, a count is a
// number with a label under it, a section is a label above a rule.
import 'package:flutter/material.dart';

import '../theme/app_theme.dart';

const List<String> _months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const List<String> _days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/// '2026-12-12 09:30:00' → 'Sat 12 Dec 2026 · 09:30'
String formatWhen(String? raw) {
  if (raw == null || raw.length < 16) return raw ?? '';
  final DateTime? d = DateTime.tryParse(raw.replaceFirst(' ', 'T'));
  if (d == null) return raw;
  final String hh = d.hour.toString().padLeft(2, '0');
  final String mm = d.minute.toString().padLeft(2, '0');
  return '${_days[d.weekday - 1]} ${d.day} ${_months[d.month - 1]} ${d.year} · $hh:$mm';
}

String formatDay(String? raw) {
  if (raw == null || raw.length < 10) return raw ?? '';
  final DateTime? d = DateTime.tryParse(raw.substring(0, 10));
  if (d == null) return raw.substring(0, 10);
  return '${_days[d.weekday - 1]} ${d.day} ${_months[d.month - 1]}';
}

/// 'Today', 'Tomorrow', 'in 4 days', '2 days ago' — so a list needs no arithmetic.
String relativeDay(String? raw) {
  final DateTime? d = DateTime.tryParse((raw ?? '').replaceFirst(' ', 'T'));
  if (d == null) return '';
  final DateTime now = DateTime.now();
  final int days = DateTime(d.year, d.month, d.day)
      .difference(DateTime(now.year, now.month, now.day))
      .inDays;
  if (days == 0) return 'Today';
  if (days == 1) return 'Tomorrow';
  if (days == -1) return 'Yesterday';
  return days > 0 ? 'in $days days' : '${-days} days ago';
}

Color stateColor(String state) => switch (state) {
  'confirmed' || 'delivered' || 'done' => Palette.accent,
  'cancelled' || 'failed' || 'bounced' => const Color(0xFFB3261E),
  'booked' || 'queued' => const Color(0xFF5B6B69),
  'sent' => const Color(0xFF2F6FBF),
  'attended' || 'completed' => Palette.teal,
  _ => const Color(0xFF6C7A78),
};

String stateLabel(String state) => switch (state) {
  'booked' => 'Booked',
  'confirmed' => 'Confirmed',
  'cancelled' => 'Cancelled',
  'attended' => 'Attended',
  'no_show' => 'No show',
  'completed' => 'Completed',
  'queued' => 'Queued',
  'sent' => 'Sent',
  'delivered' => 'Delivered',
  'bounced' => 'Bounced',
  'failed' => 'Failed',
  'done' => 'Done',
  _ => state,
};

class StateDot extends StatelessWidget {
  const StateDot({super.key, required this.state, this.label});
  final String state;
  final String? label;

  @override
  Widget build(BuildContext context) {
    final Color c = stateColor(state);
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 4),
      decoration: BoxDecoration(
        color: c.withValues(alpha: 0.11),
        borderRadius: BorderRadius.circular(20),
      ),
      child: Row(mainAxisSize: MainAxisSize.min, children: <Widget>[
        Container(width: 7, height: 7, decoration: BoxDecoration(color: c, shape: BoxShape.circle)),
        const SizedBox(width: 6),
        Text(label ?? stateLabel(state),
            style: TextStyle(color: c, fontSize: 11.5, fontWeight: FontWeight.w600)),
      ]),
    );
  }
}

class OpsStat extends StatelessWidget {
  const OpsStat({super.key, required this.value, required this.label, this.tone});
  final String value;
  final String label;
  final Color? tone;

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    return Expanded(
      child: Container(
        padding: const EdgeInsets.symmetric(vertical: 12, horizontal: 10),
        decoration: BoxDecoration(
          color: (tone ?? Palette.teal).withValues(alpha: 0.07),
          borderRadius: BorderRadius.circular(12),
        ),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: <Widget>[
          Text(value,
              style: t.textTheme.titleLarge?.copyWith(
                  color: tone ?? Palette.tealDeep, fontWeight: FontWeight.w700)),
          const SizedBox(height: 2),
          Text(label, style: t.textTheme.bodySmall?.copyWith(color: t.colorScheme.outline)),
        ]),
      ),
    );
  }
}

//      A section label must be usable inside a Row. It takes only the width its
//      text needs (mainAxisSize.min, no flex child), because a Row gives a
//      non-flex child unbounded width and an Expanded there throws in debug.
class SectionLabel extends StatelessWidget {
  const SectionLabel({super.key, required this.text, this.trailing});
  final String text;
  final Widget? trailing;

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    return Padding(
      padding: const EdgeInsets.only(bottom: 8, top: 4),
      child: Row(mainAxisSize: MainAxisSize.min, children: <Widget>[
        Text(text.toUpperCase(),
            style: t.textTheme.labelSmall?.copyWith(
                letterSpacing: 0.8, color: t.colorScheme.outline, fontWeight: FontWeight.w700)),
        if (trailing != null) ...<Widget>[const SizedBox(width: 8), trailing!],
      ]),
    );
  }
}

/// A card with a leading time column, a title, a state and an optional action.
class OpsCard extends StatelessWidget {
  const OpsCard({
    super.key,
    required this.title,
    required this.subtitle,
    required this.state,
    this.meta,
    this.trailing,
    this.onTap,
  });

  final String title;
  final String subtitle;
  final String state;
  final String? meta;
  final Widget? trailing;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    return Container(
      margin: const EdgeInsets.only(bottom: 10),
      decoration: BoxDecoration(
        color: t.cardColor,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: t.dividerColor.withValues(alpha: 0.6)),
      ),
      child: InkWell(
        borderRadius: BorderRadius.circular(14),
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.fromLTRB(14, 12, 12, 12),
          child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: <Widget>[
            Container(
              width: 4,
              height: 44,
              margin: const EdgeInsets.only(right: 12, top: 2),
              decoration: BoxDecoration(
                color: stateColor(state),
                borderRadius: BorderRadius.circular(2),
              ),
            ),
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: <Widget>[
                Row(children: <Widget>[
                  Expanded(
                    child: Text(title,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: t.textTheme.titleSmall),
                  ),
                  const SizedBox(width: 8),
                  StateDot(state: state),
                ]),
                const SizedBox(height: 3),
                Text(subtitle, style: t.textTheme.bodySmall?.copyWith(color: t.colorScheme.outline)),
                if (meta != null && meta!.isNotEmpty) ...<Widget>[
                  const SizedBox(height: 4),
                  Text(meta!, style: t.textTheme.bodySmall),
                ],
              ]),
            ),
            if (trailing != null) const SizedBox(width: 8),
            ?trailing,
          ]),
        ),
      ),
    );
  }
}

/// The module a screen belongs to, as a chip. Several screens are both a
/// working surface and the evidence for a week, and saying which week keeps a
/// reviewer from having to guess.
class ModuleBadge extends StatelessWidget {
  const ModuleBadge({super.key, required this.label});
  final String label;

  @override
  Widget build(BuildContext context) {
    return Container(
      margin: const EdgeInsets.only(left: 6),
      padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
      decoration: BoxDecoration(
        color: Palette.tealDeep,
        borderRadius: BorderRadius.circular(5),
      ),
      child: Text(label,
          style: const TextStyle(
              color: Colors.white, fontSize: 9.5, fontWeight: FontWeight.w700, letterSpacing: 0.3)),
    );
  }
}

/// A titled group of destinations, so a long list reads as sections instead of a
/// pile of tiles.
class OpsGroupLabel extends StatelessWidget {
  const OpsGroupLabel({super.key, required this.text});
  final String text;

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 18, 16, 6),
      child: Text(text.toUpperCase(),
          style: t.textTheme.labelSmall?.copyWith(
              letterSpacing: 0.9, color: t.colorScheme.outline, fontWeight: FontWeight.w700)),
    );
  }
}
