// lib/screens/home_shell.dart
//
// The staff console. Five destinations, in the order a clinic works: today's
// appointments, the follow-up register behind them, the messages that went out
// and came back, the tasks those replies created, and everything else.
//
// A student never sees this shell: they get their own page, and the server
// refuses every route behind these tabs.
import 'package:flutter/material.dart';

import '../api/clinic_api.dart';
import '../app_routes.dart';
import 'clinic_today_screen.dart';
import 'follow_ups_screen.dart';
import 'messages_screen.dart';
import 'portal_screen.dart';
import 'tasks_screen.dart';
import 'widgets_placeholder.dart' show MoreScreen;

class HomeShell extends StatefulWidget {
  const HomeShell({super.key, required this.onSignOut});
  final VoidCallback onSignOut;
  @override
  State<HomeShell> createState() => _HomeShellState();
}

class _HomeShellState extends State<HomeShell> {
  int _index = 0;

  /// Set when something sends the user to a specific filter. FollowUpsScreen
  /// applies it in didUpdateWidget, so tapping the same scope twice still works.
  String? _followUpScope;
  int _scopeSeq = 0;

  void _openFollowUps(String scope) {
    setState(() {
      _followUpScope = scope;
      _scopeSeq++;
      _index = 1;
    });
  }

  void _openFollowUp(int id) {
    Navigator.of(context).pushNamed(AppRoutes.followUp, arguments: id);
  }

  @override
  Widget build(BuildContext context) {
    // A student gets one page and a way out. The staff tabs would be a lie as
    // well as a dead end: the server refuses every one of them.
    if (ClinicApi.instance.role == 'student') {
      return PortalScreen(onSignOut: widget.onSignOut);
    }

    final List<String> titles = <String>[
      'Today',
      'Follow-ups',
      'Messages',
      'Tasks',
      'More',
    ];
    final List<Widget> screens = <Widget>[
      const ClinicTodayScreen(),
      FollowUpsScreen(
        key: ValueKey<int>(_scopeSeq),
        initialScope: _followUpScope,
      ),
      const MessagesScreen(),
      const TasksScreen(),
      MoreScreen(onSignOut: widget.onSignOut, onOpenFollowUps: _openFollowUps, onOpenFollowUp: _openFollowUp),
    ];
    final int safe = _index.clamp(0, screens.length - 1);

    return Scaffold(
      appBar: AppBar(
        title: Text(titles[safe]),
        actions: <Widget>[
          Padding(
            padding: const EdgeInsets.only(right: 12),
            child: Center(
              child: Text(
                '${ClinicApi.instance.displayName} · ${ClinicApi.instance.role}',
                style: const TextStyle(color: Colors.white70, fontSize: 11),
              ),
            ),
          ),
        ],
      ),
      body: IndexedStack(index: safe, children: screens),
      bottomNavigationBar: NavigationBar(
        selectedIndex: safe,
        onDestinationSelected: (int i) => setState(() => _index = i),
        destinations: const <NavigationDestination>[
          NavigationDestination(icon: Icon(Icons.today_outlined), selectedIcon: Icon(Icons.today), label: 'Today'),
          NavigationDestination(icon: Icon(Icons.event_note_outlined), selectedIcon: Icon(Icons.event_note), label: 'Follow-ups'),
          NavigationDestination(icon: Icon(Icons.chat_bubble_outline), selectedIcon: Icon(Icons.chat_bubble), label: 'Messages'),
          NavigationDestination(icon: Icon(Icons.task_alt_outlined), selectedIcon: Icon(Icons.task_alt), label: 'Tasks'),
          NavigationDestination(icon: Icon(Icons.more_horiz), label: 'More'),
        ],
      ),
    );
  }
}
