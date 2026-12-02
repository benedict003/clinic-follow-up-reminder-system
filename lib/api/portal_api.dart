// lib/api/portal_api.dart
//
// The student's own view (/api/portal/*). Separate from ClinicalApi on purpose:
// a student session must not be one typo away from a staff endpoint, and the
// server refuses those anyway — this file is the client half of that boundary.
import 'clinic_api.dart';
import '../models/portal.dart';

class PortalApi {
  PortalApi._();
  static final PortalApi instance = PortalApi._();

  ClinicApi get _api => ClinicApi.instance;

  Future<PortalOverview> overview() async {
    final Map<String, dynamic> data =
        await _api.request('GET', '/api/portal/follow-ups');
    return PortalOverview.fromJson(data);
  }
}

extension PortalActions on PortalApi {
  /// Everything the portal shows, in one call.
  Future<PortalSummary> summary() async {
    final Map<String, dynamic> d = await _api.request('GET', '/api/portal/summary');
    return PortalSummary.fromJson(d);
  }

  /// 'confirm' or 'cancel' — the server writes it back and cancels the nudges.
  Future<String> respond(int appointmentId, String action) async {
    final Map<String, dynamic> d = await _api
        .request('POST', '/api/portal/appointments/$appointmentId/respond', body: {'action': action});
    return '${d['message'] ?? 'Done.'}';
  }

  /// A message typed by the patient. Stored in the clinic's inbox and raised as
  /// a task, so somebody answers it.
  Future<PortalTimelineEntry> sendMessage(String body) async {
    final Map<String, dynamic> d =
        await _api.request('POST', '/api/portal/messages', body: {'body': body});
    final Map<String, dynamic> m = ((d['message'] as Map?) ?? const {}).cast<String, dynamic>();
    return PortalTimelineEntry.fromJson(<String, dynamic>{
      'id': 'in-${m['id']}',
      'direction': 'me',
      'body': m['body'],
      'at': m['createdAt'],
      'status': 'waiting',
      'action': m['action'],
    });
  }
}
