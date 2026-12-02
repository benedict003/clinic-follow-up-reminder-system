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
