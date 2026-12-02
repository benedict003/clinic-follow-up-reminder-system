// lib/models/ops.dart
//
// The shapes the clinic console reads. Kept in one file because they are one
// screen family: an appointment, the messages planned for it, the replies that
// come back, and the tasks those replies turn into.
class OpsOverview {
  const OpsOverview({
    required this.today, required this.unconfirmed, required this.confirmed,
    required this.queued, required this.deliveredToday, required this.bounced,
    required this.openTasks, required this.clinicalTasks, required this.unhandledReplies,
  });

  final int today, unconfirmed, confirmed, queued, deliveredToday, bounced;
  final int openTasks, clinicalTasks, unhandledReplies;

  factory OpsOverview.fromJson(Map<String, dynamic> j) => OpsOverview(
    today: _i(j['today']), unconfirmed: _i(j['unconfirmed']), confirmed: _i(j['confirmed']),
    queued: _i(j['queued']), deliveredToday: _i(j['deliveredToday']), bounced: _i(j['bounced']),
    openTasks: _i(j['openTasks']), clinicalTasks: _i(j['clinicalTasks']),
    unhandledReplies: _i(j['unhandledReplies']),
  );
}

int _i(Object? v) => (v as num?)?.toInt() ?? 0;

class Appointment {
  const Appointment({
    required this.id, required this.patientId, required this.patientName,
    required this.kind, required this.startsAt, required this.provider,
    required this.channel, required this.status, this.location,
  });

  final int id;
  final String patientId, patientName, kind, startsAt, provider, channel, status;
  final String? location;

  bool get isOpen => status == 'booked' || status == 'confirmed';
  bool get isConfirmed => status == 'confirmed';

  factory Appointment.fromJson(Map<String, dynamic> j) => Appointment(
    id: _i(j['id']),
    patientId: '${j['patientId'] ?? ''}',
    patientName: '${j['patientName'] ?? ''}',
    kind: '${j['kind'] ?? 'visit'}',
    startsAt: '${j['startsAt'] ?? ''}',
    provider: '${j['provider'] ?? ''}',
    channel: '${j['channel'] ?? 'sms'}',
    status: '${j['status'] ?? 'booked'}',
    location: j['location']?.toString(),
  );
}

class OpsMessage {
  const OpsMessage({
    required this.id, required this.patientId, required this.patientName,
    required this.channel, required this.templateKey, required this.windowKey,
    required this.body, required this.status, required this.dueAt,
    this.sentAt, this.deliveredAt, this.errorCode, this.providerMessageId,
  });

  final int id;
  final String patientId, patientName, channel, templateKey, windowKey, body, status, dueAt;
  final String? sentAt, deliveredAt, errorCode, providerMessageId;

  factory OpsMessage.fromJson(Map<String, dynamic> j) => OpsMessage(
    id: _i(j['id']),
    patientId: '${j['patientId'] ?? ''}',
    patientName: '${j['patientName'] ?? ''}',
    channel: '${j['channel'] ?? 'sms'}',
    templateKey: '${j['templateKey'] ?? ''}',
    windowKey: '${j['windowKey'] ?? ''}',
    body: '${j['body'] ?? ''}',
    status: '${j['status'] ?? 'queued'}',
    dueAt: '${j['dueAt'] ?? ''}',
    sentAt: j['sentAt']?.toString(),
    deliveredAt: j['deliveredAt']?.toString(),
    errorCode: j['errorCode']?.toString(),
    providerMessageId: j['providerMessageId']?.toString(),
  );
}

class OpsReply {
  const OpsReply({
    required this.id, required this.patientId, required this.patientName,
    required this.channel, required this.body, required this.action,
    required this.handled, required this.createdAt,
  });

  final int id;
  final String patientId, patientName, channel, body, action, createdAt;
  final bool handled;

  factory OpsReply.fromJson(Map<String, dynamic> j) => OpsReply(
    id: _i(j['id']),
    patientId: '${j['patientId'] ?? ''}',
    patientName: '${j['patientName'] ?? 'Unknown sender'}',
    channel: '${j['channel'] ?? 'sms'}',
    body: '${j['body'] ?? ''}',
    action: '${j['action'] ?? 'unknown'}',
    handled: j['handled'] == true,
    createdAt: '${j['createdAt'] ?? ''}',
  );
}

class OpsTask {
  const OpsTask({
    required this.id, required this.kind, required this.role,
    required this.title, required this.status, required this.createdAt,
    this.detail, this.patientName, this.patientId, this.startsAt, this.provider,
  });

  final int id;
  final String kind, role, title, status, createdAt;
  final String? detail, patientName, patientId, startsAt, provider;

  bool get isClinical => kind == 'clinical_handoff';

  factory OpsTask.fromJson(Map<String, dynamic> j) => OpsTask(
    id: _i(j['id']),
    kind: '${j['kind'] ?? 'other'}',
    role: '${j['role'] ?? 'front_desk'}',
    title: '${j['title'] ?? ''}',
    status: '${j['status'] ?? 'open'}',
    createdAt: '${j['createdAt'] ?? ''}',
    detail: j['detail']?.toString(),
    patientName: j['patientName']?.toString(),
    patientId: j['patientId']?.toString(),
    startsAt: j['startsAt']?.toString(),
    provider: j['provider']?.toString(),
  );
}

// ── the module report ──────────────────────────────────────────────────────
class ModuleCheck {
  const ModuleCheck({
    required this.name,
    required this.ok,
    required this.detail,
    required this.declared,
    required this.probe,
    required this.command,
    required this.ms,
  });
  final String name, detail;
  final bool ok, declared;

  /// What the server actually ran to reach this verdict.
  final String probe;

  /// The same thing as a command a person could type, plus the time it took.
  final String command;
  final int ms;

  factory ModuleCheck.fromJson(Map<String, dynamic> j) => ModuleCheck(
    name: '${j['name'] ?? ''}',
    ok: j['ok'] == true,
    detail: '${j['detail'] ?? ''}',
    declared: j['declared'] == true,
    probe: '${j['probe'] ?? ''}',
    command: '${j['command'] ?? j['probe'] ?? ''}',
    ms: (j['ms'] as num?)?.toInt() ?? 0,
  );
}

class ModuleStatus {
  const ModuleStatus({required this.id, required this.title, required this.checks});
  final int id;
  final String title;
  final List<ModuleCheck> checks;

  int get passed => checks.where((c) => c.ok).length;
  int get declared => checks.where((c) => c.declared).length;

  factory ModuleStatus.fromJson(Map<String, dynamic> j) => ModuleStatus(
    id: (j['id'] as num?)?.toInt() ?? 0,
    title: '${j['title'] ?? ''}',
    checks: ((j['checks'] as List?) ?? const [])
        .map((e) => ModuleCheck.fromJson((e as Map).cast<String, dynamic>()))
        .toList(growable: false),
  );
}

class SystemReport {
  const SystemReport({required this.modules, required this.totals, required this.generatedAt, required this.durationMs});
  final List<ModuleStatus> modules;
  final Map<String, int> totals;
  final String generatedAt;
  final int durationMs;

  factory SystemReport.fromJson(Map<String, dynamic> j) => SystemReport(
    modules: ((j['modules'] as List?) ?? const [])
        .map((e) => ModuleStatus.fromJson((e as Map).cast<String, dynamic>()))
        .toList(growable: false),
    totals: ((j['totals'] as Map?) ?? const {}).map((k, v) => MapEntry('$k', (v as num?)?.toInt() ?? 0)),
    generatedAt: '${j['generatedAt'] ?? ''}',
    durationMs: (j['durationMs'] as num?)?.toInt() ?? 0,
  );
}

/// One line of the terminal a module run produces. `kind` decides the colour;
/// the text is exactly what the server observed, in the order it ran.
class TerminalLine {
  const TerminalLine({required this.kind, required this.text});
  final String kind;
  final String text;

  factory TerminalLine.fromJson(Map<String, dynamic> j) => TerminalLine(
    kind: '${j['kind'] ?? 'detail'}',
    text: '${j['text'] ?? ''}',
  );
}

class ModuleRun {
  const ModuleRun({required this.id, required this.title, required this.lines, required this.durationMs});
  final int id;
  final String title;
  final List<TerminalLine> lines;
  final int durationMs;

  factory ModuleRun.fromJson(Map<String, dynamic> j) {
    final Map<String, dynamic> m = ((j['module'] as Map?) ?? const {}).cast<String, dynamic>();
    return ModuleRun(
      id: (m['id'] as num?)?.toInt() ?? 0,
      title: '${m['title'] ?? ''}',
      lines: ((j['lines'] as List?) ?? const [])
          .map((e) => TerminalLine.fromJson((e as Map).cast<String, dynamic>()))
          .toList(growable: false),
      durationMs: (j['durationMs'] as num?)?.toInt() ?? 0,
    );
  }
}

/// The permission the system check runs under. The server enforces it, so this
/// is a view of a real gate, not a preference.
class CheckConsent {
  const CheckConsent({
    required this.allowed,
    required this.scopes,
    required this.ttlMs,
    this.by,
    this.source,
    this.expiresAt,
    this.host,
    this.user,
    this.desktopFile,
  });

  final bool allowed;
  /// scope key → the sentence the dialog shows for it.
  final Map<String, String> scopes;
  final int ttlMs;
  final String? by;
  final String? source;
  final String? expiresAt;
  final String? host;
  final String? user;
  final String? desktopFile;

  factory CheckConsent.fromJson(Map<String, dynamic> j) {
    final Map<String, dynamic> c = ((j['consent'] as Map?) ?? const {}).cast<String, dynamic>();
    return CheckConsent(
      allowed: j['allowed'] == true,
      scopes: ((j['scopes'] as Map?) ?? const {})
          .map((k, v) => MapEntry('$k', '$v')),
      ttlMs: (j['ttlMs'] as num?)?.toInt() ?? 0,
      by: c['by']?.toString(),
      source: c['source']?.toString(),
      expiresAt: c['expiresAt']?.toString(),
      host: j['host']?.toString(),
      user: j['user']?.toString(),
      desktopFile: j['desktopFile']?.toString(),
    );
  }
}
