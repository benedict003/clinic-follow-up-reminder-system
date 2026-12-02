// lib/api/ops_api.dart
//
// The clinic console endpoints (/api/ops/*) and the live module report. Separate
// from ClinicalApi so the register and the console can change without touching
// each other's contract.
import 'clinic_api.dart';
import '../models/ops.dart';

class OpsApi {
  OpsApi._();
  static final OpsApi instance = OpsApi._();

  ClinicApi get _api => ClinicApi.instance;

  Future<OpsOverview> overview() async {
    final Map<String, dynamic> d = await _api.request('GET', '/api/ops/overview');
    return OpsOverview.fromJson((d['overview'] as Map).cast<String, dynamic>());
  }

  Future<List<Appointment>> appointments({String? from, String? to, String? status}) async {
    final List<String> q = <String>[];
    if (from != null) q.add('from=${Uri.encodeQueryComponent(from)}');
    if (to != null) q.add('to=${Uri.encodeQueryComponent(to)}');
    if (status != null) q.add('status=$status');
    final Map<String, dynamic> d =
        await _api.request('GET', '/api/ops/appointments${q.isEmpty ? '' : '?${q.join('&')}'}');
    return ((d['appointments'] as List?) ?? const [])
        .map((e) => Appointment.fromJson((e as Map).cast<String, dynamic>()))
        .toList(growable: false);
  }

  Future<(Appointment, int)> book({
    required String patientId,
    required String startsAt,
    required String provider,
    String kind = 'visit',
    String channel = 'sms',
    String? location,
  }) async {
    final Map<String, dynamic> d = await _api.request('POST', '/api/ops/appointments', body: {
      'patientId': patientId,
      'startsAt': startsAt,
      'provider': provider,
      'kind': kind,
      'channel': channel,
      if (location != null && location.trim().isNotEmpty) 'location': location.trim(),
    });
    final int queued = ((d['queued'] as Map?)?['created'] as num?)?.toInt() ?? 0;
    return (Appointment.fromJson((d['appointment'] as Map).cast<String, dynamic>()), queued);
  }

  Future<Appointment> cancel(int id, String reason) async {
    final Map<String, dynamic> d = await _api.request('POST', '/api/ops/appointments/$id/cancel',
        body: {'reason': reason});
    return Appointment.fromJson((d['appointment'] as Map).cast<String, dynamic>());
  }

  Future<List<OpsMessage>> messages({String? status}) async {
    final Map<String, dynamic> d = await _api.request(
        'GET', '/api/ops/messages${status == null ? '' : '?status=$status'}');
    return ((d['messages'] as List?) ?? const [])
        .map((e) => OpsMessage.fromJson((e as Map).cast<String, dynamic>()))
        .toList(growable: false);
  }

  Future<List<OpsReply>> replies() async {
    final Map<String, dynamic> d = await _api.request('GET', '/api/ops/replies');
    return ((d['replies'] as List?) ?? const [])
        .map((e) => OpsReply.fromJson((e as Map).cast<String, dynamic>()))
        .toList(growable: false);
  }

  Future<List<OpsTask>> tasks({String status = 'open', String? role}) async {
    final Map<String, dynamic> d = await _api.request(
        'GET', '/api/ops/tasks?status=$status${role == null ? '' : '&role=$role'}');
    return ((d['tasks'] as List?) ?? const [])
        .map((e) => OpsTask.fromJson((e as Map).cast<String, dynamic>()))
        .toList(growable: false);
  }

  Future<void> resolveTask(int id, String note) =>
      _api.request('POST', '/api/ops/tasks/$id/resolve', body: {'note': note});

  Future<SystemReport> systemReport() async {
    final Map<String, dynamic> d = await _api.request('GET', '/api/system/modules');
    return SystemReport.fromJson(d);
  }

  // ── the permission the check runs under ─────────────────────────────────
  Future<CheckConsent> consentStatus() async {
    final Map<String, dynamic> d = await _api.request('GET', '/api/system/consent');
    return CheckConsent.fromJson(d);
  }

  Future<void> grantConsent({String? note}) async {
    await _api.request('POST', '/api/system/consent', body: <String, dynamic>{'note': note});
  }

  Future<void> revokeConsent() => _api.request('DELETE', '/api/system/consent');

  /// Runs one module's probes on the server and returns the terminal view.
  Future<ModuleRun> runModule(int id) async {
    final Map<String, dynamic> d = await _api.request('GET', '/api/system/modules/$id');
    return ModuleRun.fromJson(d);
  }
}
