const PDFDocument = require('pdfkit');
const { SECTION_LABELS } = require('./extraction');

function pdf(res, name, title, render) {
  const doc = new PDFDocument({ size: 'A4', margin: 52, info: { Title: title, Author: 'Career Companion' } });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${name}"`);
  doc.on('error', () => res.destroy());
  doc.pipe(res);
  render(doc);
  doc.end();
}

function candidatePdf(res, draft) {
  const compact = draft.layout === 'compact';
  pdf(res, 'career-companion-resume.pdf', 'Resume', (doc) => {
    doc.font('Helvetica-Bold').fillColor('#142436').fontSize(compact ? 23 : 28).text(draft.name);
    const contact = [draft.email, draft.phone].filter(Boolean).join('  |  ');
    if (contact) doc.moveDown(0.4).font('Helvetica').fillColor('#304258').fontSize(10).text(contact);
    for (const [key, label] of Object.entries(SECTION_LABELS)) {
      const content = draft.sections[key];
      if (!content) continue;
      doc.moveDown(compact ? 0.65 : 1).fillColor('#142436').font('Helvetica-Bold').fontSize(compact ? 10 : 12).text(label.toUpperCase());
      doc.moveDown(0.3).fillColor('#181c22').font('Helvetica').fontSize(compact ? 10 : 11)
        .text(content, { lineGap: compact ? 1 : 3 });
    }
  });
}

function evidenceText(item) {
  const location = [
    item.section ? SECTION_LABELS[item.section] : 'Job description',
    item.page && `page ${item.page}`,
    item.line && `line ${item.line}`,
    item.source === 'user-confirmed' && 'confirmed by candidate',
  ].filter(Boolean).join(', ');
  return `${location}: ${item.text}`;
}

function reportPdf(res, match) {
  pdf(res, 'career-companion-private-report.pdf', 'Private career analysis', (doc) => {
    const title = (text) => doc.moveDown(0.8).font('Helvetica-Bold').fontSize(13).fillColor('#142436').text(text);
    const line = (text) => doc.moveDown(0.2).font('Helvetica').fontSize(10).fillColor('#181c22').text(text);
    doc.font('Helvetica-Bold').fontSize(24).text('Private career analysis');
    line(match.title || 'Saved role analysis');
    const result = match.result;
    if (!result) {
      title('Legacy keyword match');
      line(`Original score: ${match.score ?? 'Unavailable'}`);
      line(`Matched: ${(match.matched || []).join(', ') || 'None recorded'}`);
      line(`Missing: ${(match.missing || []).join(', ') || 'None recorded'}`);
      return;
    }
    title(result.label);
    line(result.score === null ? 'Insufficient evidence for a score' : `${result.score}% compatibility estimate`);
    line(`Method: ${result.mode}. Model: ${result.model} (${result.modelRevision}). Version: ${result.version}`);
    if (result.fallbackReason) line(result.fallbackReason);
    result.warnings.forEach(line);
    line(`Analysis date: ${result.asOf.slice(0, 10)}. Total applicable weight: ${result.denominator}.`);
    title('Score components');
    for (const component of result.components) {
      line(`${component.label}: ${component.status}; weight ${component.applicableWeight} of ${component.configuredWeight}; value ${component.value?.toFixed(3) ?? 'unavailable'}; contribution ${component.contribution.toFixed(2)} points.`);
      if (component.uncertainty) line(component.uncertainty);
      for (const excerpt of component.evidence.slice(0, 2)) line(evidenceText(excerpt));
    }
    title('Requirement evidence');
    for (const item of result.requirements) {
      line(`${item.options.join(' or ')} (${item.priority}): ${item.status}.`);
      if (item.jd[0]) line(evidenceText(item.jd[0]));
      if (item.resume[0]) line(evidenceText(item.resume[0]));
    }
    if (result.recommendations.related.length) {
      title('Related passages');
      for (const pair of result.recommendations.related) {
        line(`Cosine similarity: ${pair.cosine.toFixed(2)}`);
        line(evidenceText(pair.resume));
        line(evidenceText(pair.jd));
      }
    }
    title('Private recommendations');
    for (const action of result.recommendations.actions) {
      line(`${action.title}. Job evidence: ${action.reason}`);
      action.steps.forEach(line);
    }
    for (const feedback of result.recommendations.feedback) line(`${feedback.section}: ${feedback.text}`);
  });
}

module.exports = { candidatePdf, reportPdf };
