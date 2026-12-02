// lib/screens/register_patient_sheet.dart
//
// Registering a patient, by hand, at the desk. A nurse or a doctor can do this:
// the clinic is the source of the register, and a register a clerk cannot add to
// is a register that goes stale.
//
// The channel fields exist because a patient with no address is a patient the
// clinic cannot remind. Leaving them blank is allowed, and the sheet says what
// that costs rather than refusing the registration.
import 'package:flutter/material.dart';

import '../api/clinical_api.dart';
import '../models/clinical.dart';
import '../api/clinic_api.dart';

class RegisterPatientSheet extends StatefulWidget {
  const RegisterPatientSheet({super.key});

  @override
  State<RegisterPatientSheet> createState() => _RegisterPatientSheetState();
}

class _RegisterPatientSheetState extends State<RegisterPatientSheet> {
  final GlobalKey<FormState> _form = GlobalKey<FormState>();
  final TextEditingController _id = TextEditingController();
  final TextEditingController _name = TextEditingController();
  final TextEditingController _phone = TextEditingController();
  final TextEditingController _email = TextEditingController();
  String _category = 'student';
  String _channel = 'sms';
  bool _optOut = false;
  bool _busy = false;
  String? _error;

  @override
  void dispose() {
    _id.dispose();
    _name.dispose();
    _phone.dispose();
    _email.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    if (!(_form.currentState?.validate() ?? false)) return;
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final ClinicalPatient p = await ClinicalApi.instance.createPatient(
        id: _id.text.trim(),
        name: _name.text.trim(),
        category: _category,
        contactNumber: _phone.text.trim(),
        email: _email.text.trim(),
        preferredChannel: _channel,
        optOut: _optOut,
      );
      if (!mounted) return;
      Navigator.of(context).pop(p);
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _busy = false;
        _error = e is ApiException ? e.message : '$e';
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    return Padding(
      padding: EdgeInsets.only(
        left: 20, right: 20, top: 16,
        bottom: MediaQuery.of(context).viewInsets.bottom + 20,
      ),
      child: SingleChildScrollView(
        child: Form(
          key: _form,
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: <Widget>[
              Text('Register a patient', style: t.textTheme.titleMedium),
              const SizedBox(height: 4),
              Text('The clinic owns this register. Nothing here is shared outside it.',
                  style: t.textTheme.bodySmall?.copyWith(color: t.colorScheme.outline)),
              const SizedBox(height: 14),
              TextFormField(
                controller: _id,
                decoration: const InputDecoration(
                  labelText: 'Patient id',
                  helperText: 'Their student or employee number, e.g. 2026-00021',
                  border: OutlineInputBorder(),
                ),
                validator: (String? v) =>
                    (v == null || v.trim().isEmpty) ? 'An id is required' : null,
              ),
              const SizedBox(height: 12),
              TextFormField(
                controller: _name,
                textCapitalization: TextCapitalization.words,
                decoration: const InputDecoration(
                  labelText: 'Full name',
                  border: OutlineInputBorder(),
                ),
                validator: (String? v) =>
                    (v == null || v.trim().isEmpty) ? 'A name is required' : null,
              ),
              const SizedBox(height: 12),
              // Two dropdowns side by side is right on a desktop and wrong on a
              // phone: their labels overflowed by 21 px at 380. The form stacks them
              // below 460 px instead of shrinking the text.
              LayoutBuilder(builder: (BuildContext c, BoxConstraints box) {
                final Widget category = DropdownButtonFormField<String>(
                  initialValue: _category,
                  isExpanded: true,
                  decoration: const InputDecoration(
                    labelText: 'Category',
                    border: OutlineInputBorder(),
                  ),
                  items: const <DropdownMenuItem<String>>[
                    DropdownMenuItem<String>(value: 'student', child: Text('Student')),
                    DropdownMenuItem<String>(value: 'employee', child: Text('Employee')),
                  ],
                  onChanged: (String? v) => setState(() => _category = v ?? _category),
                );
                final Widget channel = DropdownButtonFormField<String>(
                  initialValue: _channel,
                  isExpanded: true,
                  decoration: const InputDecoration(
                    labelText: 'Preferred channel',
                    border: OutlineInputBorder(),
                  ),
                  items: const <DropdownMenuItem<String>>[
                    DropdownMenuItem<String>(value: 'sms', child: Text('SMS')),
                    DropdownMenuItem<String>(value: 'whatsapp', child: Text('Messaging')),
                    DropdownMenuItem<String>(value: 'email', child: Text('Email')),
                    DropdownMenuItem<String>(value: 'voice', child: Text('Voice')),
                  ],
                  onChanged: (String? v) => setState(() => _channel = v ?? _channel),
                );
                if (box.maxWidth < 460) {
                  return Column(children: <Widget>[
                    category,
                    const SizedBox(height: 12),
                    channel,
                  ]);
                }
                return Row(children: <Widget>[
                  Expanded(child: category),
                  const SizedBox(width: 12),
                  Expanded(child: channel),
                ]);
              }),
              const SizedBox(height: 12),
              TextFormField(
                controller: _phone,
                keyboardType: TextInputType.phone,
                decoration: const InputDecoration(
                  labelText: 'Mobile number',
                  helperText: 'Used for SMS, messaging and voice',
                  border: OutlineInputBorder(),
                ),
              ),
              const SizedBox(height: 12),
              TextFormField(
                controller: _email,
                keyboardType: TextInputType.emailAddress,
                decoration: const InputDecoration(
                  labelText: 'Email',
                  border: OutlineInputBorder(),
                ),
                validator: (String? v) {
                  final String s = (v ?? '').trim();
                  if (s.isEmpty) return null;
                  return RegExp(r'^[^@\s]+@[^@\s]+\.[^@\s]+$').hasMatch(s)
                      ? null
                      : 'That does not look like an email address';
                },
              ),
              const SizedBox(height: 8),
              SwitchListTile(
                contentPadding: EdgeInsets.zero,
                value: _optOut,
                onChanged: (bool v) => setState(() => _optOut = v),
                title: const Text('Patient has opted out of reminders'),
                subtitle: const Text('Recorded now, respected by every send'),
              ),
              if ((_phone.text.trim().isEmpty && _email.text.trim().isEmpty))
                Padding(
                  padding: const EdgeInsets.only(top: 4, bottom: 4),
                  child: Text(
                    'No address yet: the patient can be registered and booked, but no reminder '
                    'will be queued until a number or mailbox is added.',
                    style: t.textTheme.bodySmall?.copyWith(color: t.colorScheme.error),
                  ),
                ),
              if (_error != null) ...<Widget>[
                const SizedBox(height: 8),
                Container(
                  padding: const EdgeInsets.all(10),
                  decoration: BoxDecoration(
                    color: t.colorScheme.errorContainer,
                    borderRadius: BorderRadius.circular(10),
                  ),
                  child: Text(_error!, style: t.textTheme.bodySmall),
                ),
              ],
              const SizedBox(height: 16),
              FilledButton.icon(
                onPressed: _busy ? null : _save,
                icon: _busy
                    ? const SizedBox(height: 16, width: 16, child: CircularProgressIndicator(strokeWidth: 2))
                    : const Icon(Icons.person_add_alt),
                label: const Text('Register patient'),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
