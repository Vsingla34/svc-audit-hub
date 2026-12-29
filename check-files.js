// Tells you which files in this project are old or missing. It only reads; it changes nothing.
// Run from C:\\dev\\AuditorFlow:   node check-files.js
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const latest = {
    'App.tsx': 'cafbc0eee58c1504',
    'src/auth/AuthContext.tsx': '11cfd64d94c339ac',
    'src/components/AdminJobCard.tsx': '683cd362d6ab42ce',
    'src/components/AppShell.tsx': 'f0b738305a1ebf0e',
    'src/components/AppText.tsx': '61b586419e72995e',
    'src/components/ApplicantDetails.tsx': '109d9063a737eb9c',
    'src/components/AssignmentCard.tsx': '62aa512d1dfaa14c',
    'src/components/Attendance.tsx': 'd95739162f0bf0aa',
    'src/components/BottomBar.tsx': '5f001dc0a560b9ba',
    'src/components/ConnectionBanner.tsx': '7e6cd279f45ac10e',
    'src/components/Gradient.tsx': '6d6842c424a865d8',
    'src/components/KeyboardScroll.tsx': '62af2870e3c0163c',
    'src/components/Notifications.tsx': 'f44ce9401cd81029',
    'src/components/PopupHost.tsx': '9228d94c6514ad91',
    'src/components/PullRefresh.tsx': '95e1cf8978ec0607',
    'src/components/SideMenu.tsx': '4b489e17bd934251',
    'src/components/Skeleton.tsx': 'fca951fec342349d',
    'src/components/Sticker.tsx': '30d4db910012ce28',
    'src/components/UpdatePrompt.tsx': 'c861af964c4f617f',
    'src/components/adminUi.tsx': '55884875bc00ffc1',
    'src/components/authUi.tsx': 'b270daa5a8bae6f9',
    'src/components/form.tsx': '487ad2c997b164ab',
    'src/components/listControls.tsx': '2d881367e6947cb1',
    'src/components/ui.tsx': 'a342b5b786fcc1e8',
    'src/lib/accountDeletion.ts': 'd15e0b3adb8700a5',
    'src/lib/adminQueries.ts': 'ff843e7534e1db45',
    'src/lib/applicantProfile.ts': 'ff1d78904daf6f5c',
    'src/lib/applicants.ts': '330bfb010bb0293f',
    'src/lib/assignments.ts': '3d1ff9b900a59088',
    'src/lib/files.ts': '2952ae3c279b374f',
    'src/lib/formDraft.ts': 'e502ece48b42e2ba',
    'src/lib/format.ts': '68ac08ad44195905',
    'src/lib/googleAuth.ts': 'a74f44075485fa78',
    'src/lib/location.ts': '31cec32228148127',
    'src/lib/network.ts': '1ba1425f08545878',
    'src/lib/notificationTarget.ts': '21855bcb6b6de7cf',
    'src/lib/popup.ts': 'bc24e7d266f5170c',
    'src/lib/privacy.ts': '3e95f01cabf7cdfd',
    'src/lib/profileOptions.ts': 'f421ddc4db62f8dc',
    'src/lib/push.ts': '1b43c05634afdc5e',
    'src/lib/roles.ts': 'bd609a2bc1b5c65c',
    'src/lib/savedSignIn.ts': '8f66c0920924020c',
    'src/lib/shareJob.ts': 'c83f8f44f88c2a23',
    'src/lib/supabase.ts': '9b8ca3b9a7d342b5',
    'src/lib/terms.ts': '0e62494d307548e8',
    'src/lib/update.ts': '8f8af358bca227ca',
    'src/lib/useAvatar.ts': 'b4a255e2e10763c1',
    'src/lib/useModalTop.ts': '82ff794c9610265c',
    'src/lib/useWaiting.ts': 'ed3bae24bfe1f4f6',
    'src/navigation/RootNavigator.tsx': 'a0b80c94ff01bc41',
    'src/screens/AccountScreen.tsx': '15b2f499de5e9e86',
    'src/screens/AssignmentDetailScreen.tsx': '5e3c14a13dad0a6a',
    'src/screens/AuthScreen.tsx': 'f9a4687415f01605',
    'src/screens/AvailableJobsScreen.tsx': 'dd4fbd387690e84a',
    'src/screens/BankKycScreen.tsx': '97ca494a145cb7c2',
    'src/screens/ComingSoonScreen.tsx': '4022be42b1b587af',
    'src/screens/EarningsScreen.tsx': 'f9735034df218b5d',
    'src/screens/MyApplicationsScreen.tsx': '31873c6f30318fed',
    'src/screens/MyAssignmentsScreen.tsx': 'a2bb93a0289d25f2',
    'src/screens/ProfileEditScreen.tsx': '9969eb7512f74882',
    'src/screens/ProfileSetupScreen.tsx': 'b0b235681af63c61',
    'src/screens/SetupNeededScreen.tsx': '6144e013ec95ea10',
    'src/screens/SplashScreen.tsx': '019dba259597f3f0',
    'src/screens/TermsGateScreen.tsx': '9d1286422396e95a',
    'src/screens/admin/AdminApplicationsScreen.tsx': '972177908c39232c',
    'src/screens/admin/AdminAssignmentsScreen.tsx': '0eb0f127c2ffd593',
    'src/screens/admin/AdminAttendanceScreen.tsx': 'a6709208ca4cfbf4',
    'src/screens/admin/AdminDeadlinesScreen.tsx': '6faceb928b0a462a',
    'src/screens/admin/AdminDeletionsScreen.tsx': 'e33b49c858efbf8a',
    'src/screens/admin/AdminNotifyScreen.tsx': '22b9c61bf75778c4',
    'src/screens/admin/AdminOverviewScreen.tsx': '5ec392784a237200',
    'src/screens/admin/AdminReportsScreen.tsx': 'c091fffd13015799',
    'src/screens/admin/AdminRolesScreen.tsx': 'f37fe44a0ae1bbf2',
    'src/screens/admin/AdminUsersScreen.tsx': '0c41d22627ef155e',
    'src/screens/admin/AssignmentFormScreen.tsx': 'eb46f39c315d4ed7',
    'src/theme.ts': 'dac2aadf490b64b2',
};

const bad = [];
for (const [file, want] of Object.entries(latest)) {
    const full = path.join(__dirname, file);
    if (!fs.existsSync(full)) { bad.push('MISSING    ' + file); continue; }
    const text = fs.readFileSync(full, 'utf8').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').trimEnd();
    const got = crypto.createHash('sha256').update(text).digest('hex').slice(0, 16);
    if (got !== want) bad.push('DIFFERENT  ' + file);
}
console.log(bad.length ? bad.join('\n') + '\n\n' + bad.length + ' file(s) need attention.' : 'All ' + Object.keys(latest).length + ' files are up to date.');