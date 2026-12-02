// Guards against the bug class that froze the web build: any exception thrown
// during layout leaves the Scaffold (and its slivers) partially laid out, and
// every later pointer event then dies in hit-testing, so the whole app stops
// responding while still painting.
//
// The original case: AppTheme set `minimumSize: Size.fromHeight(48)` (minWidth
// = infinity) and a FilledButton sat inside a Row, where the width is
// unbounded. Layout threw "BoxConstraints forces an infinite width" on the
// Secure exchange screen and nothing on the page could be tapped afterwards.
//
// Run with: flutter test test/screen_layout_test.dart
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import 'package:clinic_follow_up_reminder_system/screens/home_shell.dart';
import 'package:clinic_follow_up_reminder_system/screens/follow_up_detail_screen.dart';
import 'package:clinic_follow_up_reminder_system/screens/login_screen.dart';
import 'package:clinic_follow_up_reminder_system/screens/patients_screen.dart';
import 'package:clinic_follow_up_reminder_system/screens/portal_screen.dart';
import 'package:clinic_follow_up_reminder_system/screens/clinic_today_screen.dart';
import 'package:clinic_follow_up_reminder_system/screens/messages_screen.dart';
import 'package:clinic_follow_up_reminder_system/screens/tasks_screen.dart';
import 'package:clinic_follow_up_reminder_system/screens/system_screen.dart';
import 'package:clinic_follow_up_reminder_system/screens/register_patient_sheet.dart';
import 'package:clinic_follow_up_reminder_system/screens/widgets_placeholder.dart';
import 'package:clinic_follow_up_reminder_system/screens/secure_exchange_screen.dart';
import 'package:clinic_follow_up_reminder_system/screens/settings_screen.dart';
import 'package:clinic_follow_up_reminder_system/theme/app_theme.dart';
import 'package:clinic_follow_up_reminder_system/widgets/ops.dart';

void main() {
  /// Layout and hit-test a screen at both capture widths (the module report
  /// uses 1280x800 and 380x800) and fail on any framework error.
  Future<void> expectCleanBuild(
    WidgetTester tester,
    String label,
    Widget home,
    Size size,
  ) async {
    final List<String> errors = <String>[];
    final void Function(FlutterErrorDetails)? previous = FlutterError.onError;
    FlutterError.onError = (FlutterErrorDetails d) => errors.add(d.exceptionAsString());

    tester.view.physicalSize = size;
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.reset);

    await tester.pumpWidget(MaterialApp(theme: AppTheme.light(), home: home));
    for (int i = 0; i < 6; i++) {
      await tester.pump(const Duration(milliseconds: 120));
    }
    // Touch several points: hit-testing is where an unlaid-out render object
    // surfaces as a user-visible freeze.
    for (final Offset point in <Offset>[
      const Offset(40, 40),
      const Offset(200, 300),
      const Offset(600, 500),
    ]) {
      await tester.tapAt(point);
      await tester.pump(const Duration(milliseconds: 60));
    }

    FlutterError.onError = previous;
    expect(errors, isEmpty,
        reason: '$label at ${size.width.toInt()}x${size.height.toInt()}');
  }

  for (final Size size in <Size>[const Size(1280, 800), const Size(380, 800)]) {
    testWidgets('secure exchange lays out and hit-tests at ${size.width.toInt()}',
        (WidgetTester tester) async {
      await expectCleanBuild(tester, 'secure exchange', const SecureExchangeScreen(), size);
    });

    testWidgets('server & session lays out and hit-tests at ${size.width.toInt()}',
        (WidgetTester tester) async {
      await expectCleanBuild(tester, 'settings', const SettingsScreen(), size);
    });

    testWidgets('shell lays out and hit-tests at ${size.width.toInt()}',
        (WidgetTester tester) async {
      await expectCleanBuild(tester, 'shell', HomeShell(onSignOut: () {}), size);
    });

    testWidgets('follow-up record lays out at ${size.width.toInt()}', (WidgetTester tester) async {
      await expectCleanBuild(tester, 'follow-up detail', const FollowUpDetailScreen(followUpId: 1), size);
    });

    testWidgets('clinic today lays out at ${size.width.toInt()}', (WidgetTester tester) async {
      await expectCleanBuild(tester, 'clinic today', const ClinicTodayScreen(), size);
    });

    testWidgets('messages lays out at ${size.width.toInt()}', (WidgetTester tester) async {
      await expectCleanBuild(tester, 'messages', const MessagesScreen(), size);
    });

    testWidgets('tasks lays out at ${size.width.toInt()}', (WidgetTester tester) async {
      await expectCleanBuild(tester, 'tasks', const TasksScreen(), size);
    });

    testWidgets('system check lays out at ${size.width.toInt()}', (WidgetTester tester) async {
      await expectCleanBuild(tester, 'system check', const SystemScreen(), size);
    });

    testWidgets('register patient sheet lays out at ${size.width.toInt()}', (WidgetTester tester) async {
      await expectCleanBuild(tester, 'register patient', const Scaffold(body: RegisterPatientSheet()), size);
    });

    testWidgets('more lays out at ${size.width.toInt()}', (WidgetTester tester) async {
      // No taps here: the tiles push named routes this bare app does not define,
      // and the point of this test is the layout of the grouped list.
      final List<String> errors = <String>[];
      final void Function(FlutterErrorDetails)? previous = FlutterError.onError;
      FlutterError.onError = (FlutterErrorDetails d) => errors.add(d.exceptionAsString());
      tester.view.physicalSize = size;
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);

      await tester.pumpWidget(MaterialApp(
        theme: AppTheme.light(),
        home: Scaffold(body: MoreScreen(onSignOut: () {})),
      ));
      await tester.pump(const Duration(milliseconds: 200));

      FlutterError.onError = previous;
      expect(errors, isEmpty, reason: 'more at ${size.width.toInt()}x${size.height.toInt()}');
      expect(find.text('M15'), findsOneWidget);
      expect(find.text('M13'), findsOneWidget);
      expect(find.text('Modules & system check'), findsOneWidget);
    });

    testWidgets('student portal lays out at ${size.width.toInt()}', (WidgetTester tester) async {
      await expectCleanBuild(tester, 'student portal', PortalScreen(onSignOut: () {}), size);
    });

    testWidgets('patient register lays out at ${size.width.toInt()}', (WidgetTester tester) async {
      await expectCleanBuild(tester, 'patients', const PatientsScreen(), size);
    });

    testWidgets('login lays out and hit-tests at ${size.width.toInt()}',
        (WidgetTester tester) async {
      await expectCleanBuild(tester, 'login', LoginScreen(onSignedIn: () {}), size);
    });
  }

  // The console's section label sits in a Row next to a segmented control. A
  // widget with a flex child (Expanded) used as a non-flex Row child throws
  // "children have non-zero flex but incoming width constraints are unbounded",
  // and after that exception every tap in the app dies while the screen still
  // paints — which is exactly how a frozen UI looks. This test holds that shape.
  testWidgets('section label survives being placed in a Row', (WidgetTester tester) async {
    final List<String> errors = <String>[];
    final void Function(FlutterErrorDetails)? previous = FlutterError.onError;
    FlutterError.onError = (FlutterErrorDetails d) => errors.add(d.exceptionAsString());

    await tester.pumpWidget(MaterialApp(
      theme: AppTheme.light(),
      home: Scaffold(
        body: Column(children: <Widget>[
          Row(children: <Widget>[
            Expanded(child: SectionLabel(text: "Today's appointments")),
            const SizedBox(width: 10),
            const Text('segmented'),
          ]),
          Row(children: <Widget>[
            const SectionLabel(text: 'a label with its own width'),
            const SizedBox(width: 10),
            const Text('control'),
          ]),
        ]),
      ),
    ));
    await tester.pump(const Duration(milliseconds: 200));

    FlutterError.onError = previous;
    expect(errors, isEmpty, reason: 'SectionLabel must not use flex inside a Row');
  });
}
