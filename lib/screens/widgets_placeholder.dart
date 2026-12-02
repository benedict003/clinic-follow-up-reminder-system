// lib/screens/widgets_placeholder.dart
import 'package:flutter/material.dart';

import '../api/clinic_api.dart';
import '../app_routes.dart';
import 'patients_screen.dart';
import 'reminders_screen.dart';
import 'system_screen.dart';

class MoreScreen extends StatelessWidget {
  const MoreScreen({
    super.key,
    required this.onSignOut,
    this.onOpenFollowUps,
    this.onOpenFollowUp,
  });

  final VoidCallback onSignOut;
  final void Function(String scope)? onOpenFollowUps;
  final void Function(int id)? onOpenFollowUp;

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
        const Divider(),
        ListTile(
          leading: const Icon(Icons.notifications_active_outlined),
          title: const Text('Reminder queue'),
          subtitle: const Text('Every automation attempt, retry and alert'),
          trailing: const Icon(Icons.chevron_right),
          onTap: () => Navigator.of(context).push(
            MaterialPageRoute<void>(builder: (_) => const RemindersScreen()),
          ),
        ),
        ListTile(
          leading: const Icon(Icons.people_outline),
          title: const Text('Patient register'),
          subtitle: const Text('Who is being followed, and how to reach them'),
          trailing: const Icon(Icons.chevron_right),
          onTap: () => Navigator.of(context).push(
            MaterialPageRoute<void>(builder: (_) => const PatientsScreen()),
          ),
        ),
        const Divider(),
        ListTile(
          leading: const Icon(Icons.fact_check_outlined),
          title: const Text('Modules & system check'),
          subtitle: const Text('Live verification of every module against this server'),
          trailing: const Icon(Icons.chevron_right),
          onTap: () => Navigator.of(context).push(
            MaterialPageRoute<void>(builder: (_) => const SystemScreen()),
          ),
        ),
        ListTile(
          leading: const Icon(Icons.lock_outline),
          title: const Text('Secure exchange'),
          subtitle: const Text('What may leave the clinic, and in what form'),
          trailing: const Icon(Icons.chevron_right),
          onTap: () => Navigator.of(context).pushNamed(AppRoutes.secureExchange),
        ),
        ListTile(
          leading: const Icon(Icons.dns_outlined),
          title: const Text('Server & session'),
          subtitle: Text(api.baseUrl),
          trailing: const Icon(Icons.chevron_right),
          onTap: () => Navigator.of(context).pushNamed(AppRoutes.settings),
        ),
        const Divider(),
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
