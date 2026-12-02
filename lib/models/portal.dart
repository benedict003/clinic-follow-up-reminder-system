// lib/models/portal.dart
//
// What a student is allowed to see, and nothing more. The shape mirrors the
// server projection in backend/portal.js: adding a field here that the server
// does not send would be a lie, and sending one the screen does not need would
// be a privacy decision made by accident.
class PortalPatient {
  const PortalPatient({required this.id, required this.name, required this.category});

  final String id;
  final String name;
  final String category;

  factory PortalPatient.fromJson(Map<String, dynamic> j) => PortalPatient(
    id: '${j['id'] ?? ''}',
    name: '${j['name'] ?? ''}',
    category: '${j['category'] ?? ''}',
  );
}

class PortalFollowUp {
  const PortalFollowUp({
    required this.id,
    required this.dueDate,
    required this.reason,
    required this.status,
    this.lastContactAt,
  });

  final int id;
  final String dueDate;
  final String reason;
  final String status;
  final String? lastContactAt;

  /// True when the clinic has not yet reached the student about it.
  bool get awaiting => status == 'scheduled';

  factory PortalFollowUp.fromJson(Map<String, dynamic> j) => PortalFollowUp(
    id: (j['id'] as num?)?.toInt() ?? 0,
    dueDate: '${j['dueDate'] ?? ''}',
    reason: '${j['reason'] ?? ''}',
    status: '${j['status'] ?? ''}',
    lastContactAt: j['lastContactAt']?.toString(),
  );
}

class PortalOverview {
  const PortalOverview({required this.patient, required this.followUps});

  final PortalPatient patient;
  final List<PortalFollowUp> followUps;

  factory PortalOverview.fromJson(Map<String, dynamic> j) => PortalOverview(
    patient: PortalPatient.fromJson((j['patient'] as Map?)?.cast<String, dynamic>() ?? const {}),
    followUps: ((j['followUps'] as List?) ?? const [])
        .map((e) => PortalFollowUp.fromJson((e as Map).cast<String, dynamic>()))
        .toList(growable: false),
  );
}

/// An appointment as the patient sees it. Only the fields a patient needs.
class PortalAppointment {
  const PortalAppointment({
    required this.id,
    required this.startsAt,
    required this.provider,
    required this.status,
    required this.kind,
    this.location,
  });

  final int id;
  final String startsAt, provider, status, kind;
  final String? location;

  bool get isOpen => status == 'booked' || status == 'confirmed';
  bool get isConfirmed => status == 'confirmed';

  factory PortalAppointment.fromJson(Map<String, dynamic> j) => PortalAppointment(
    id: (j['id'] as num?)?.toInt() ?? 0,
    startsAt: '${j['startsAt'] ?? ''}',
    provider: '${j['provider'] ?? ''}',
    status: '${j['status'] ?? 'booked'}',
    kind: '${j['kind'] ?? 'visit'}',
    location: j['location']?.toString(),
  );
}

/// One line of the conversation: a reminder the clinic sent, or a message the
/// patient wrote. Direction decides which side it sits on.
class PortalTimelineEntry {
  const PortalTimelineEntry({
    required this.id,
    required this.direction,
    required this.body,
    required this.at,
    required this.status,
    this.action,
  });

  final String id;
  final String direction; // 'clinic' | 'me'
  final String body, at, status;
  final String? action;

  bool get fromClinic => direction == 'clinic';

  factory PortalTimelineEntry.fromJson(Map<String, dynamic> j) => PortalTimelineEntry(
    id: '${j['id'] ?? ''}',
    direction: '${j['direction'] ?? 'clinic'}',
    body: '${j['body'] ?? ''}',
    at: '${j['at'] ?? ''}',
    status: '${j['status'] ?? ''}',
    action: j['action']?.toString(),
  );
}

class PortalSummary {
  const PortalSummary({
    required this.patient,
    required this.followUps,
    required this.appointments,
    required this.timeline,
    this.nextAppointment,
    this.preferredChannel,
    this.optOut = false,
  });

  final PortalPatient patient;
  final List<PortalFollowUp> followUps;
  final List<PortalAppointment> appointments;
  final List<PortalTimelineEntry> timeline;
  final PortalAppointment? nextAppointment;
  final String? preferredChannel;
  final bool optOut;

  factory PortalSummary.fromJson(Map<String, dynamic> j) {
    final Map<String, dynamic> p = ((j['patient'] as Map?) ?? const {}).cast<String, dynamic>();
    return PortalSummary(
      patient: PortalPatient.fromJson(p),
      followUps: ((j['followUps'] as List?) ?? const [])
          .map((e) => PortalFollowUp.fromJson((e as Map).cast<String, dynamic>()))
          .toList(growable: false),
      appointments: ((j['appointments'] as List?) ?? const [])
          .map((e) => PortalAppointment.fromJson((e as Map).cast<String, dynamic>()))
          .toList(growable: false),
      timeline: ((j['timeline'] as List?) ?? const [])
          .map((e) => PortalTimelineEntry.fromJson((e as Map).cast<String, dynamic>()))
          .toList(growable: false),
      nextAppointment: j['nextAppointment'] == null
          ? null
          : PortalAppointment.fromJson((j['nextAppointment'] as Map).cast<String, dynamic>()),
      preferredChannel: p['preferredChannel']?.toString(),
      optOut: p['optOut'] == true,
    );
  }
}
