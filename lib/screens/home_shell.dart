// lib/screens/home_shell.dart
//
// The staff console. Five destinations, in the order a clinic works: today's
// appointments, the patient register (with registration on the same screen), the
// messages that went out and came back, the tasks those replies created, and the
// queue behind it all.
//
// A student never sees this shell: they get their own page, and the server
// refuses every route behind these tabs.
import 'package:flutter/material.dart';

import '../api/clinic_api.dart';
import 'clinic_today_screen.dart';
import 'messages_screen.dart';
import 'patients_screen.dart';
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

  @override
  Widget build(BuildContext context) {
    // A student gets one page and a way out. The staff tabs would be a lie as
    // well as a dead end: the server refuses every one of them.
    if (ClinicApi.instance.role == 'student') {
      return PortalScreen(onSignOut: widget.onSignOut);
    }

    final List<String> titles = <String>[
      'Today',
      'Patients',
      'Messages',
      'Tasks',
      'More',
    ];
    final List<Widget> screens = <Widget>[
      const ClinicTodayScreen(),
      const PatientsScreen(),
      const MessagesScreen(),
      const TasksScreen(),
      MoreScreen(onSignOut: widget.onSignOut),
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
          NavigationDestination(icon: Icon(Icons.people_outline), selectedIcon: Icon(Icons.people), label: 'Patients'),
          NavigationDestination(icon: Icon(Icons.chat_bubble_outline), selectedIcon: Icon(Icons.chat_bubble), label: 'Messages'),
          NavigationDestination(icon: Icon(Icons.task_alt_outlined), selectedIcon: Icon(Icons.task_alt), label: 'Tasks'),
          NavigationDestination(icon: Icon(Icons.more_horiz), label: 'More'),
        ],
      ),
    );
  }
}
