import type { Area } from '../shared/model.ts'

const de = {
  all: 'Alle', filters: 'Filter', visible_n: '{n} sichtbar', inside: 'Du bist drinnen', inside_hint: 'Draußen warten vielleicht Leute.', in_five: 'In 5 Min.', area_n: 'Bereich {n}', seen_all: 'sichtbar für alle', seen_groups: 'sichtbar für Gruppen', seen_count: 'nur mitgezählt', map_label: 'Karte der Messe mit den Raucherbereichen', alert_tap: 'Antippen sagt „{group}“ Bescheid', alert_again: 'Neuer Alarm', one_coming: 'Eine Person kommt mit', n_coming: '{n} kommen mit', checkin_at: 'An {area} einchecken', group_new: 'Neue Gruppe', group_alerts: 'Alarme aus dieser Gruppe', group_outside: '{n} von {max} sind sichtbar draußen',
  edit_lighter: 'Feuerzeug gestalten', remove_drawing: 'Bild entfernen', l_color: 'Farbe', l_cap: 'Kappe', l_art: 'Motiv', draw: 'Selbst malen', draw_hint: 'Alle, die dich sehen, sehen auch dein Bild.', draw_canvas: 'Malfläche. Pfeiltasten bewegen, Leertaste malt.', draw_at: 'Zeile {y}, Spalte {x}: {what}', brush: 'Stift', eraser: 'Radierer', undo: 'Rückgängig', clear: 'Leeren', l_reset: 'Zurück zum Original', c_red: 'Rot', c_blue: 'Blau', c_yellow: 'Gelb', c_green: 'Grün', c_white: 'Weiß', c_black: 'Schwarz', c_pink: 'Rosa', c_teal: 'Türkis', c_orange: 'Orange', c_violet: 'Violett', cap_steel: 'Stahl', cap_gold: 'Gold', cap_copper: 'Kupfer', cap_black: 'Schwarz', a_plain: 'Ohne', a_stripes: 'Streifen', a_dot: 'Uhr', a_check: 'Karos', a_label: 'Etikett', a_bolt: 'Blitz', a_heart: 'Herz', a_wave: 'Wellen',
  now: 'Jetzt', areas: 'Bereiche', alert: 'Alarm', groups: 'Gruppen', me: 'Ich',
  home_title: 'Draußen', home_empty: 'Niemand Sichtbares draußen. Irgendwer muss anfangen.', home_hidden: 'Es ist jemand draußen, aber nur für die eigenen Gruppen oder gar nicht sichtbar. Unter „Bereiche“ siehst du, wo.',
  filter_empty: 'Niemand passt zu diesem Filter.', 
  checkin: 'Einchecken', going_soon: 'Geh in 5 raus', 
  arrived: 'Bin da', leave: 'Auschecken', cancel_soon: 'Doch nicht', extend: '+20 Min.', minutes_left: 'noch {n} Min.', soon: 'gleich da',
  vis_all: 'Alle', vis_groups: 'Gruppen', vis_count: 'Nur zählen',
  vis_all_hint: 'Alle bei Kippr sehen dich.', vis_groups_hint: 'Nur wer mit dir in einer Gruppe ist, sieht dich.', vis_count_hint: 'Du zählst mit, aber niemand sieht deinen Namen.',
  seen_by: 'Sichtbar für', how_long: 'Wie lange?', minutes: '{n} Min.', where: 'Wo?',
  coming: 'Komme!', coming_sent: 'Angekündigt', comes: '{who} kommt zu dir',
  report: 'Melden', block: 'Blockieren', block_confirm: '{who} blockieren? Ihr seht euch dann gegenseitig nicht mehr.',
  report_reason: 'Was ist passiert?', send_report: 'Meldung senden', reported: 'Danke, die Meldung ist angekommen.', close: 'Schließen',
  areas_title: 'Raucherbereiche', areas_note: 'Nur ausgewiesene Bereiche laut c3nav. Schilder vor Ort gehen vor.',
  route: 'Weg zeigen', people_here: '{n} da', nobody_here: 'leer', 
  qr_title: 'Du stehst hier?', unknown_area: 'Diesen Bereich gibt es nicht (mehr).',
  alert_title: 'Wer kommt mit?', alert_button: 'Ich geh eine rauchen', alert_group: 'Welche Gruppe?', when: 'Wann?', when_now: 'Jetzt', when_in5: 'In 5 Minuten',
  alert_none: 'Du bist noch in keiner Gruppe. Ohne Gruppe hört dich niemand.', alert_sent: 'Alarm ist raus', alert_says: '{who} geht eine rauchen', alert_waiting: 'Noch keine Antwort',
  recent_alerts: 'Aktuelle Alarme', a_coming: 'Komme', a_later: 'Später', a_no: 'Gerade nicht', starts_in: 'in {n} Min.', starts_now: 'jetzt',
  groups_title: 'Deine Gruppen', groups_empty: 'Noch keine Gruppe. Erstelle eine oder lass dir einen Link schicken.', group_name: 'Name der Gruppe', group_create: 'Gruppe erstellen', back: 'Zurück',
  owner: 'verwaltet', invite: 'Einladen', invite_new: 'Einladungslink erstellen', invite_hint: 'Der Link gilt 24 Stunden.', invite_revoke: 'Link ungültig machen', copy: 'Link kopieren', copied: 'Kopiert.', share: 'Teilen',
  muted: 'stumm', rename: 'Umbenennen', save: 'Speichern', saved: 'Gespeichert.', remove: 'Entfernen', make_owner: 'Verwaltung übergeben',
  remove_confirm: '{who} aus der Gruppe entfernen?', owner_confirm: 'Die Verwaltung an {who} übergeben?', group_leave: 'Gruppe verlassen', group_leave_confirm: 'Die Gruppe wirklich verlassen?', group_delete: 'Gruppe löschen', group_delete_confirm: 'Die Gruppe für alle löschen?',
  join_title: 'Einladung zu „{name}“', join: 'Beitreten', join_note: 'Mitglieder sehen dein Profil und bekommen deine Alarme.',
  profile_consent: 'Alles hier ist freiwillig. Mit dem Speichern willigst du ein, dass wir deine Angaben speichern und den Leuten zeigen, die dich sehen dürfen, auch wenn sie etwas über Gesundheit oder Sexualleben verraten. Löschen kannst du sie jederzeit.', edit_profile: 'Profil bearbeiten', pronouns: 'Pronomen', bio: 'Über dich', dect: 'DECT-Nummer', optional: 'freiwillig', tags: 'Tags', tags_count: '{n} von {max}', flirt_hint: '„Offen für Flirts“ sehen nur Leute, die das auch angegeben haben.',
  t_commitment: 'Commitment', t_smoking: 'Was', t_supplies: 'Ausrüstung', t_mood: 'Stimmung', t_social: 'Außerdem',
  one_drag: 'ein Zug', one_cig: 'eine Kippe', nur_kurz: 'nur kurz (34 Min.)', whole_pack: 'ganze Schachtel', long_term: 'feste Rauchbeziehung', quitting: 'höre eigentlich auf',
  filter: 'Filter', rolling: 'Selbstgedrehte', vape: 'Vape', pipe: 'Pfeife oder Zigarre', shisha: 'Shisha', non_smoker: 'rauche nicht, komme mit',
  has_lighter: 'hab Feuer', needs_lighter: 'brauch Feuer', can_share: 'geb was ab', needs_one: 'schnorre', pocket_ashtray: 'hab Taschenaschenbecher',
  small_talk: 'Smalltalk', deep_tech: 'Techniktiefgang', silence: 'schweigen', rant: 'über Talk aufregen', fresh_air: 'eigentlich nur Luft',
  first_congress: 'erster Congress', alone: 'allein hier', german: 'Deutsch', english: 'Englisch', flirt: 'offen für Flirts',
  quiet: 'Ruhe', quiet_off: 'Ruhe beenden', quiet_until: 'Ruhe bis {time}', quiet_hint: 'Keine Alarme und keine Mitteilungen.', hours: '{n} Std.',
  push: 'Mitteilungen', push_on: 'Mitteilungen einschalten', push_off: 'Mitteilungen ausschalten', push_active: 'Mitteilungen sind an.', push_why: 'Damit dich Alarme auch bei gesperrtem Handy erreichen. Sie laufen verschlüsselt über den Push-Dienst deines Browsers (Google, Mozilla, Apple oder Microsoft), auch in den USA, wo der Datenschutz schwächer sein kann.', push_denied: 'Dein Browser blockiert Mitteilungen. Erlaube sie in den Browser-Einstellungen für diese Seite.', push_unsupported: 'Dieser Browser kann keine Mitteilungen.',
  push_ios: 'Auf dem iPhone gehen Mitteilungen erst nach dem Installieren:', push_ios1: 'In Safari auf „Teilen“ tippen', push_ios2: '„Zum Home-Bildschirm“ wählen', push_ios3: 'Kippr von dort öffnen und hier einschalten',
  security: 'Anmeldung und Sicherheit', passkeys: 'Passkeys', passkey_added: 'Passkey vom {date}', passkey_add: 'Passkey hinzufügen', password_change: 'Passwort ändern', new_password: 'Neues Passwort', totp_change: 'Neue Authenticator-App', codes_left: 'Noch {n} Wiederherstellungscodes', codes_new: 'Neue Codes erstellen', sessions: 'Angemeldete Geräte', this_device: 'dieses Gerät', since: 'seit {date}', sign_out_device: 'Abmelden',
  blocked_people: 'Blockierte', blocked_none: 'Niemand blockiert.', unblock: 'Freigeben', language: 'Sprache', sign_out: 'Abmelden', delete_account: 'Konto löschen', delete_confirm: 'Konto endgültig löschen? Das lässt sich nicht rückgängig machen.',
  quit_help: 'Aufhören', quit_text: 'Kostenlose Hilfe:',
  welcome: 'Find jemanden, der mit rausgeht', welcome_text: 'Einchecken, sehen, wer da ist, der Gruppe Bescheid sagen. Ohne E-Mail, ohne Standortverfolgung.',
  your_lighter: 'Dein Nickname bestimmt dein Feuerzeug. Später kannst du es umgestalten.', method: 'Womit?', sign_up: 'Konto erstellen', sign_in: 'Anmelden', handle: 'Nickname', handle_hint: '2 bis 24 Zeichen: Buchstaben, Ziffern, Punkt, Strich, Unterstrich. Öffentlich sichtbar.', adult: 'Ich bin mindestens 18 Jahre alt.',
  with_passkey: 'Passkey', with_password: 'Passwort und 2FA', password: 'Passwort', password_hint: 'Mindestens 12 Zeichen.', totp_code: 'Code aus der Authenticator-App', code_any: 'Code aus der App oder Wiederherstellungscode', next: 'Weiter',
  passkey_lost: 'Passkey verloren', recovery_code: 'Wiederherstellungscode', recovery_hint: 'Danach gleich einen neuen Passkey hinzufügen.', password_account_hint: 'Konten mit Passwort brauchen Passwort und Code.',
  scan: 'Scanne das mit deiner Authenticator-App', secret_manual: 'Oder gib den Schlüssel ein:', open_authenticator: 'In Authenticator-App öffnen', confirm_code: 'Bestätigen',
  codes_title: 'Deine Wiederherstellungs\u00adcodes', codes_text: 'Jeder Code geht einmal. Wir zeigen sie nur jetzt. Ohne Codes und ohne Gerät ist das Konto weg: Es gibt keinen anderen Weg zurück.', codes_copy: 'Codes kopieren', codes_done: 'Ich habe sie gespeichert',
  reauth: 'Kurz bestätigen, dass du es bist', reauth_passkey: 'Mit Passkey bestätigen',
  admin: 'Moderation', admin_none: 'Keine Meldungen. Alle benehmen sich.', reported_by: 'gemeldet von {who}', suspend: 'Sperren', unsuspend: 'Entsperren', dismiss: 'Erledigt', suspended_people: 'Gesperrt', suspended: 'Dieses Konto ist gesperrt.', account_gone: 'Konto gelöscht',
  privacy: 'Was wir speichern', legal: 'Impressum', legal_privacy: 'Datenschutz', offline: 'Keine Verbindung. Was du siehst, ist vielleicht veraltet.', retry: 'Nochmal senden', loading: 'Lädt …', not_found: 'Hier raucht niemand. Die Seite gibt es nicht.',
  p1: 'Nickname, freiwillige Profilangaben und Tags, bis du sie löschst.', p2: 'Dein Check-in: nur der gewählte Bereich, nie GPS. Er wird gelöscht, wenn er endet. Es gibt keinen Verlauf.', p3: 'Gruppen, Blockierungen und Anmeldedaten. Passwörter nur als Hash, 2FA-Schlüssel verschlüsselt.', p4: 'Alarme und Antworten für 2 Stunden, Meldungen für 30 Tage.', p5: 'Für Mitteilungen die Adresse beim Push-Dienst deines Browsers (Google, Mozilla, Apple oder Microsoft).', p6: 'Keine Statistik, keine Werbung, keine IP-Adressen in Protokollen. Unter 3 Personen zeigen wir nur „1-2“ an.', p7: 'Sicherungskopien bleiben 7 Tage und enthalten keine Check-ins und keine Alarme.',
  e_offline: 'Nicht gesendet, keine Verbindung.', e_server: 'Der Server hat einen Fehler gemacht. Versuch es gleich nochmal.', e_slow_down: 'Zu viele Versuche. Warte ein paar Minuten.', e_bad_request: 'Diese Eingabe geht nicht.', e_signed_out: 'Du bist abgemeldet.', e_bad_handle: 'Der Nickname passt nicht zu den Regeln.', e_handle_taken: 'Der Nickname ist vergeben.', e_adults_only: 'Kippr ist ab 18.', e_weak_password: 'Das Passwort braucht mindestens 12 Zeichen.', e_wrong_code: 'Der Code stimmt nicht. Jeder Code geht nur einmal.', e_expired: 'Das hat zu lange gedauert. Fang nochmal an.', e_signin_failed: 'Anmeldung fehlgeschlagen. Prüfe alle Angaben. Jeder Code geht nur einmal, warte sonst auf den nächsten.', e_passkey_failed: 'Der Passkey wurde nicht angenommen.', e_passkey_cancelled: 'Passkey abgebrochen oder nicht verfügbar.', e_suspended: 'Dieses Konto ist gesperrt.', e_last_method: 'Das ist dein letzter Weg ins Konto.', e_gone: 'Das gibt es nicht mehr.', e_bad_area: 'Diesen Bereich gibt es nicht.', e_too_many_tags: 'Höchstens 8 Tags.', e_bad_dect: 'DECT-Nummern haben 2 bis 6 Ziffern.', e_owner_only: 'Das darf nur, wer die Gruppe verwaltet.', e_too_many_groups: 'Du bist schon in 20 Gruppen.', e_group_full: 'Die Gruppe ist voll.', e_invite_gone: 'Die Einladung ist abgelaufen oder ungültig.', e_alert_too_soon: 'Höchstens ein Alarm alle 5 Minuten pro Gruppe.', e_push_failed: 'Mitteilungen ließen sich nicht einschalten.',
}
export type Key = keyof typeof de
const en: Record<Key, string> = {
  all: 'All', filters: 'Filters', visible_n: '{n} visible', inside: 'You are inside', inside_hint: 'People may be waiting outside.', in_five: 'In 5 min', area_n: 'Area {n}', seen_all: 'visible to everyone', seen_groups: 'visible to groups', seen_count: 'counted only', map_label: 'Map of the venue with the smoking areas', alert_tap: 'Tap to tell “{group}”', alert_again: 'New alert', one_coming: 'One person is coming', n_coming: '{n} are coming', checkin_at: 'Check in at {area}', group_new: 'New group', group_alerts: 'Alerts from this group', group_outside: '{n} of {max} are visibly outside',
  edit_lighter: 'Design your lighter', remove_drawing: 'Remove drawing', l_color: 'Colour', l_cap: 'Cap', l_art: 'Artwork', draw: 'Draw your own', draw_hint: 'Everyone who can see you sees your drawing too.', draw_canvas: 'Canvas. Arrow keys move, space paints.', draw_at: 'Row {y}, column {x}: {what}', brush: 'Brush', eraser: 'Eraser', undo: 'Undo', clear: 'Clear', l_reset: 'Back to the original', c_red: 'Red', c_blue: 'Blue', c_yellow: 'Yellow', c_green: 'Green', c_white: 'White', c_black: 'Black', c_pink: 'Pink', c_teal: 'Teal', c_orange: 'Orange', c_violet: 'Violet', cap_steel: 'Steel', cap_gold: 'Gold', cap_copper: 'Copper', cap_black: 'Black', a_plain: 'None', a_stripes: 'Stripes', a_dot: 'Clock', a_check: 'Checks', a_label: 'Label', a_bolt: 'Bolt', a_heart: 'Heart', a_wave: 'Waves',
  now: 'Now', areas: 'Areas', alert: 'Alert', groups: 'Groups', me: 'Me',
  home_title: 'Outside', home_empty: 'Nobody visible outside. Someone has to start.', home_hidden: 'Someone is outside, but visible only to their groups or not at all. “Areas” shows where.',
  filter_empty: 'Nobody matches this filter.', 
  checkin: 'Check in', going_soon: 'Going out in 5', 
  arrived: "I'm here", leave: 'Check out', cancel_soon: 'Never mind', extend: '+20 min', minutes_left: '{n} min left', soon: 'on the way',
  vis_all: 'Everyone', vis_groups: 'Groups', vis_count: 'Count only',
  vis_all_hint: 'Everyone on Kippr can see you.', vis_groups_hint: 'Only people who share a group with you can see you.', vis_count_hint: 'You are counted, but nobody sees your name.',
  seen_by: 'Visible to', how_long: 'How long?', minutes: '{n} min', where: 'Where?',
  coming: 'Coming!', coming_sent: 'Announced', comes: '{who} is coming to you',
  report: 'Report', block: 'Block', block_confirm: 'Block {who}? You will no longer see each other.',
  report_reason: 'What happened?', send_report: 'Send report', reported: 'Thanks, your report has arrived.', close: 'Close',
  areas_title: 'Smoking areas', areas_note: 'Only designated areas from c3nav. Signs on site take priority.',
  route: 'Show the way', people_here: '{n} here', nobody_here: 'empty', 
  qr_title: 'Standing here?', unknown_area: 'This area does not exist (any more).',
  alert_title: 'Who is coming?', alert_button: "I'm going for a smoke", alert_group: 'Which group?', when: 'When?', when_now: 'Now', when_in5: 'In 5 minutes',
  alert_none: 'You are not in a group yet. Without one, nobody hears you.', alert_sent: 'Alert sent', alert_says: '{who} is going for a smoke', alert_waiting: 'No answers yet',
  recent_alerts: 'Current alerts', a_coming: 'Coming', a_later: 'Later', a_no: 'Not now', starts_in: 'in {n} min', starts_now: 'now',
  groups_title: 'Your groups', groups_empty: 'No groups yet. Create one or ask for a link.', group_name: 'Group name', group_create: 'Create group', back: 'Back',
  owner: 'owner', invite: 'Invite', invite_new: 'Create invite link', invite_hint: 'The link works for 24 hours.', invite_revoke: 'Revoke link', copy: 'Copy link', copied: 'Copied.', share: 'Share',
  muted: 'muted', rename: 'Rename', save: 'Save', saved: 'Saved.', remove: 'Remove', make_owner: 'Make owner',
  remove_confirm: 'Remove {who} from the group?', owner_confirm: 'Hand the group over to {who}?', group_leave: 'Leave group', group_leave_confirm: 'Really leave this group?', group_delete: 'Delete group', group_delete_confirm: 'Delete this group for everyone?',
  join_title: 'Invitation to “{name}”', join: 'Join', join_note: 'Members see your profile and receive your alerts.',
  profile_consent: 'Everything here is optional. By saving you agree that we store these details and show them to the people who may see you, even if they reveal something about your health or sex life. You can delete them at any time.', edit_profile: 'Edit profile', pronouns: 'Pronouns', bio: 'About you', dect: 'DECT number', optional: 'optional', tags: 'Tags', tags_count: '{n} of {max}', flirt_hint: '“Open to flirting” is shown only to people who set it too.',
  t_commitment: 'Commitment', t_smoking: 'Smoking', t_supplies: 'Supplies', t_mood: 'Mood', t_social: 'Also',
  one_drag: 'one drag', one_cig: 'one cigarette', nur_kurz: 'nur kurz (34 min)', whole_pack: 'whole pack', long_term: 'long-term smoking relationship', quitting: 'supposedly quitting',
  filter: 'filter', rolling: 'roll-your-own', vape: 'vape', pipe: 'pipe or cigar', shisha: 'shisha', non_smoker: "don't smoke, come along",
  has_lighter: 'have a lighter', needs_lighter: 'need a lighter', can_share: 'can share', needs_one: 'need one', pocket_ashtray: 'have a pocket ashtray',
  small_talk: 'small talk', deep_tech: 'deep tech talk', silence: 'silence', rant: 'rant about a talk', fresh_air: 'just air, really',
  first_congress: 'first congress', alone: 'here alone', german: 'German', english: 'English', flirt: 'open to flirting',
  quiet: 'Quiet mode', quiet_off: 'End quiet mode', quiet_until: 'Quiet until {time}', quiet_hint: 'No alerts and no notifications.', hours: '{n} h',
  push: 'Notifications', push_on: 'Turn on notifications', push_off: 'Turn off notifications', push_active: 'Notifications are on.', push_why: 'So alerts reach you while your phone is locked. They travel encrypted through the push service of your browser (Google, Mozilla, Apple or Microsoft), also in the USA, where data protection may be weaker.', push_denied: 'Your browser blocks notifications. Allow them for this site in the browser settings.', push_unsupported: 'This browser cannot show notifications.',
  push_ios: 'On iPhone, notifications work only after installing:', push_ios1: 'Tap “Share” in Safari', push_ios2: 'Choose “Add to Home Screen”', push_ios3: 'Open Kippr from there and turn them on here',
  security: 'Sign-in and security', passkeys: 'Passkeys', passkey_added: 'Passkey from {date}', passkey_add: 'Add passkey', password_change: 'Change password', new_password: 'New password', totp_change: 'New authenticator app', codes_left: '{n} recovery codes left', codes_new: 'Create new codes', sessions: 'Signed-in devices', this_device: 'this device', since: 'since {date}', sign_out_device: 'Sign out',
  blocked_people: 'Blocked', blocked_none: 'Nobody blocked.', unblock: 'Unblock', language: 'Language', sign_out: 'Sign out', delete_account: 'Delete account', delete_confirm: 'Delete your account for good? This cannot be undone.',
  quit_help: 'Quit smoking', quit_text: 'Free help (German):',
  welcome: 'Find someone to step outside with', welcome_text: 'Check in, see who is there, tell your group. No email, no location tracking.',
  your_lighter: 'Your nickname decides your lighter. You can redesign it later.', method: 'How?', sign_up: 'Create account', sign_in: 'Sign in', handle: 'Nickname', handle_hint: '2 to 24 characters: letters, digits, dot, dash, underscore. Publicly visible.', adult: 'I am at least 18 years old.',
  with_passkey: 'Passkey', with_password: 'Password and 2FA', password: 'Password', password_hint: 'At least 12 characters.', totp_code: 'Code from your authenticator app', code_any: 'Code from your app, or a recovery code', next: 'Next',
  passkey_lost: 'Lost your passkey', recovery_code: 'Recovery code', recovery_hint: 'Add a new passkey right afterwards.', password_account_hint: 'Accounts with a password need the password and a code.',
  scan: 'Scan this with your authenticator app', secret_manual: 'Or enter the key:', open_authenticator: 'Open in authenticator app', confirm_code: 'Confirm',
  codes_title: 'Your recovery codes', codes_text: 'Each code works once. We show them only now. Without codes and without your device the account is lost: there is no other way back.', codes_copy: 'Copy codes', codes_done: 'I have saved them',
  reauth: 'Quickly confirm it is you', reauth_passkey: 'Confirm with passkey',
  admin: 'Moderation', admin_none: 'No reports. Everyone behaves.', reported_by: 'reported by {who}', suspend: 'Suspend', unsuspend: 'Reinstate', dismiss: 'Dismiss', suspended_people: 'Suspended', suspended: 'This account is suspended.', account_gone: 'account deleted',
  privacy: 'What we store', legal: 'Impressum', legal_privacy: 'Datenschutz', offline: 'No connection. What you see may be out of date.', retry: 'Send again', loading: 'Loading …', not_found: 'Nobody smokes here. This page does not exist.',
  p1: 'Nickname, optional profile details and tags, until you delete them.', p2: 'Your check-in: only the area you picked, never GPS. It is deleted when it ends. There is no history.', p3: 'Groups, blocks and sign-in data. Passwords only as a hash, 2FA keys encrypted.', p4: 'Alerts and answers for 2 hours, reports for 30 days.', p5: "For notifications, the address at your browser's push service (Google, Mozilla, Apple or Microsoft).", p6: 'No analytics, no ads, no IP addresses in logs. Below 3 people we show only “1-2”.', p7: 'Backups are kept for 7 days and contain no check-ins and no alerts.',
  e_offline: 'Not sent, no connection.', e_server: 'The server made a mistake. Try again in a moment.', e_slow_down: 'Too many attempts. Wait a few minutes.', e_bad_request: 'This input does not work.', e_signed_out: 'You are signed out.', e_bad_handle: 'This nickname does not follow the rules.', e_handle_taken: 'This nickname is taken.', e_adults_only: 'Kippr is for adults only.', e_weak_password: 'The password needs at least 12 characters.', e_wrong_code: 'Wrong code. Each code works only once.', e_expired: 'That took too long. Please start again.', e_signin_failed: 'Sign-in failed. Check every field. Each code works only once, so wait for the next one if needed.', e_passkey_failed: 'The passkey was not accepted.', e_passkey_cancelled: 'Passkey cancelled or not available.', e_suspended: 'This account is suspended.', e_last_method: 'This is your last way into the account.', e_gone: 'This no longer exists.', e_bad_area: 'This area does not exist.', e_too_many_tags: 'At most 8 tags.', e_bad_dect: 'DECT numbers have 2 to 6 digits.', e_owner_only: 'Only the group owner can do this.', e_too_many_groups: 'You are already in 20 groups.', e_group_full: 'The group is full.', e_invite_gone: 'This invitation has expired or is invalid.', e_alert_too_soon: 'At most one alert every 5 minutes per group.', e_push_failed: 'Notifications could not be turned on.',
}

export type Lang = 'de' | 'en'
export let lang: Lang = (() => {
  const saved = localStorage.getItem('lang')
  return saved === 'de' || saved === 'en' ? saved : navigator.language.startsWith('de') ? 'de' : 'en'
})()
export function setLang(l: Lang) {
  lang = l
  localStorage.setItem('lang', l)
  document.documentElement.lang = l
}
export function t(key: Key, vars: Record<string, string | number> = {}) {
  return (lang === 'de' ? de : en)[key].replace(/\{(\w+)\}/g, (_, k) => String(vars[k]))
}
export const errorText = (code: string) => ('e_' + code in de ? t(('e_' + code) as Key) : t('e_server'))
export const areaName = (a?: Area) => (a ? t('area_n', { n: a.slug.split('-').at(-1)! }) : '?')
export const areaWhere = (a: Area) => (lang === 'de' ? a.where_de : a.where_en)
export const date = (ms: number) => new Date(ms).toLocaleDateString(lang, { day: 'numeric', month: 'short' })
export const time = (ms: number) => new Date(ms).toLocaleTimeString(lang, { hour: '2-digit', minute: '2-digit' })
