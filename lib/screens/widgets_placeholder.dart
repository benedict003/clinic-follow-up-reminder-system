// lib/screens/widgets_placeholder.dart
//
// More: the secondary destinations. Two of them are not settings at all — the
// follow-up board is the clinic's care register and the reminder queue is the
// automation surface a nurse uses to see a retry, an escalation or a doctor's
// alert. They are grouped as working screens, and each carries the module it
// belongs to so a reviewer can map the product to the weeks.
import 'package:flutter/material.dart';

import '../api/clinic_api.dart';
import '../app_routes.dart';
import '../widgets/ops.dart';
import 'follow_ups_screen.dart';
import 'reminders_screen.dart';
import 'system_screen.dart';

class MoreScreen extends StatelessWidget {
  const MoreScreen({super.key, required this.onSignOut});
  final VoidCallback onSignOut;

  /// These two screens are bodies, not pages: inside the shell the shell owns the
  /// title bar. Pushed from here they need one, or there is no way back.
  void _pushScreen(BuildContext context, String title, String badge, Widget body) {
    Navigator.of(context).push(MaterialPageRoute<void>(
      builder: (_) => Scaffold(
        appBar: AppBar(
          title: Row(children: <Widget>[Text(title), ModuleBadge(label: badge)]),
        ),
        body: body,
      ),
    ));
  }

  @override
  Widget build(BuildContext context) {
    final api = ClinicApi.instance;
    return ListView(
      padding: const EdgeInsets.only(bottom: 24),
      children: <Widget>[
        ListTile(
          leading: const Icon(Icons.verified_user_outlined),
          title: Text(api.displayName),
          subtitle: Text('${api.role} · @${api.user?['username']}'),
        ),
        const OpsGroupLabel(text: 'Clinic work'),
        ListTile(
          leading: const Icon(Icons.event_note_outlined),
          title: const Row(children: <Widget>[
            Flexible(child: Text('Follow-up board')),
            ModuleBadge(label: 'M15'),
          ]),
          subtitle: const Text('The care register behind the appointments'),
          trailing: const Icon(Icons.chevron_right),
          onTap: () => _pushScreen(context, 'Follow-up board', 'M15', const FollowUpsScreen()),
        ),
        ListTile(
          leading: const Icon(Icons.notifications_active_outlined),
          title: const Row(children: <Widget>[
            Flexible(child: Text('Reminder queue')),
            ModuleBadge(label: 'M13'),
          ]),
          subtitle: const Text('Every automation attempt, retry and alert'),
          trailing: const Icon(Icons.chevron_right),
          onTap: () => _pushScreen(context, 'Reminder queue', 'M13', const RemindersScreen()),
        ),
        const OpsGroupLabel(text: 'Protected exchange'),
        ListTile(
          leading: const Icon(Icons.lock_outline),
          title: const Row(children: <Widget>[
            Flexible(child: Text('Secure exchange')),
            ModuleBadge(label: 'M14'),
          ]),
          subtitle: const Text('What may leave the clinic, and in what form'),
          trailing: const Icon(Icons.chevron_right),
          onTap: () => Navigator.of(context).pushNamed(AppRoutes.secureExchange),
        ),
        const OpsGroupLabel(text: 'Review'),
        ListTile(
          leading: const Icon(Icons.fact_check_outlined),
          title: const Row(children: <Widget>[
            Flexible(child: Text('Modules & system check')),
            ModuleBadge(label: 'M13-19'),
          ]),
          subtitle: const Text('Run each module and watch the probes execute'),
          trailing: const Icon(Icons.chevron_right),
          onTap: () => Navigator.of(context).push(
            MaterialPageRoute<void>(builder: (_) => const SystemScreen()),
          ),
        ),
        const OpsGroupLabel(text: 'This device'),
        ListTile(
          leading: const Icon(Icons.dns_outlined),
          title: const Text('Server & session'),
          subtitle: Text(api.baseUrl),
          trailing: const Icon(Icons.chevron_right),
          onTap: () => Navigator.of(context).pushNamed(AppRoutes.settings),
        ),
        const Divider(height: 24),
        ListTile(
          leading: Icon(Icons.logout, color: Theme.of(context).colorScheme.error),
          title: const Text('Sign out'),
          onTap: () async {
            await ClinicApi.instance.signOut();
            onSignOut();
          },
        ),
      ],
    );
  }
}
