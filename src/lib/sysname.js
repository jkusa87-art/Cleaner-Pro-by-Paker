'use strict';
// Nazwa systemu do wyświetlenia. Rejestr (ProductName) nadal podaje „Windows 10” także w Windows 11,
// więc o wersji decyduje numer kompilacji (od 22000 to Windows 11).
const EDITIONS = {
  Core: 'Home', CoreN: 'Home', CoreSingleLanguage: 'Home', Professional: 'Pro', ProfessionalN: 'Pro',
  ProfessionalWorkstation: 'Pro for Workstations', Enterprise: 'Enterprise', EnterpriseN: 'Enterprise',
  Education: 'Education', EducationN: 'Education', ProfessionalEducation: 'Pro Education',
};

function windowsName(release, editionId, displayVersion) {
  const m = /^(\d+)\.(\d+)\.(\d+)/.exec(String(release || ''));
  if (!m) return 'Windows';
  const build = parseInt(m[3], 10);
  const major = parseInt(m[1], 10) === 10 && build >= 22000 ? '11' : (parseInt(m[1], 10) === 10 ? '10' : m[1] + '.' + m[2]);
  const ed = EDITIONS[editionId] || '';
  return 'Windows ' + major + (ed ? ' ' + ed : '') + (displayVersion ? ' ' + displayVersion : '') + ' (' + build + ')';
}

module.exports = { windowsName };
