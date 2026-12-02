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
