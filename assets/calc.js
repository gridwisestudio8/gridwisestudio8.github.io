/* Gridwise Studio calculator library: pure functions, no DOM. */
(function (root) {
  const G = 9.81;

  /* ---------- pipe flow ---------- */
  function swameeJain(Re, relRough) {
    return 0.25 / Math.pow(Math.log10(relRough / 3.7 + 5.74 / Math.pow(Re, 0.9)), 2);
  }
  function colebrook(Re, relRough) {
    let x = 1 / Math.sqrt(swameeJain(Re, relRough));          // x = 1/sqrt(f)
    for (let i = 0; i < 50; i++) {
      const nx = -2 * Math.log10(relRough / 3.7 + 2.51 * x / Re);
      if (Math.abs(nx - x) < 1e-12) { x = nx; break; }
      x = nx;
    }
    return 1 / (x * x);
  }
  function frictionFactor(Re, relRough) {
    if (Re <= 0) return 0;
    if (Re < 2300) return 64 / Re;
    return colebrook(Re, relRough);
  }
  function regime(Re) {
    if (Re < 2300) return "laminar";
    if (Re < 4000) return "transitional";
    return "turbulent";
  }
  /* flow in m3/h, D and eps in mm, nu m2/s, rho kg/m3 */
  function pipeFlow({ flowM3h, diameterMm, roughnessMm, nu, rho }) {
    const D = diameterMm / 1000;
    const A = Math.PI * D * D / 4;
    const V = flowM3h / 3600 / A;
    const Re = V * D / nu;
    const rr = roughnessMm / diameterMm;
    const f = frictionFactor(Re, rr);
    const fSJ = Re >= 2300 ? swameeJain(Re, rr) : f;
    const hlPer100 = f * (100 / D) * V * V / (2 * G);
    return { V, Re, regime: regime(Re), f, fSJ, relRough: rr, hlPer100, dpPer100kPa: rho * G * hlPer100 / 1000 };
  }

  /* ---------- pump operating point ---------- */
  function lagrange3(q, Q, Y) {
    return Y[0] * (q - Q[1]) * (q - Q[2]) / ((Q[0] - Q[1]) * (Q[0] - Q[2]))
         + Y[1] * (q - Q[0]) * (q - Q[2]) / ((Q[1] - Q[0]) * (Q[1] - Q[2]))
         + Y[2] * (q - Q[0]) * (q - Q[1]) / ((Q[2] - Q[0]) * (Q[2] - Q[1]));
  }
  function systemHead(q, p) {
    if (q <= 0) return p.staticHead;
    const r = pipeFlow({ flowM3h: q, diameterMm: p.diameterMm, roughnessMm: p.roughnessMm, nu: p.nu, rho: p.rho });
    return p.staticHead + (r.f * p.lengthM / (p.diameterMm / 1000) + p.sumK) * r.V * r.V / (2 * G);
  }
  /* p: staticHead, lengthM, diameterMm, roughnessMm, sumK, nu, rho, pumpQ[3], pumpH[3] */
  function pumpOperatingPoint(p) {
    const Q = p.pumpQ, H = p.pumpH;
    if (new Set(Q).size < 3) return { error: "The three pump flow values must be different." };
    const pumpH = q => lagrange3(q, Q, H);
    const diff = q => pumpH(q) - systemHead(q, p);
    const qMax = Math.max(...Q) * 3;
    if (diff(0) <= 0) return { error: "The pump cannot overcome the static head: its shut-off head is below the system's static head." };
    let lo = 0, hi = null, prev = diff(0);
    const steps = 600;
    for (let i = 1; i <= steps; i++) {
      const q = qMax * i / steps, d = diff(q);
      if (d <= 0 && prev > 0) { lo = qMax * (i - 1) / steps; hi = q; break; }
      prev = d;
    }
    if (hi === null) return { error: "No intersection found. Check the pump curve points." };
    for (let i = 0; i < 80; i++) { const m = (lo + hi) / 2; if (diff(m) > 0) lo = m; else hi = m; }
    const q = (lo + hi) / 2, h = systemHead(q, p);
    const V = q / 3600 / (Math.PI * Math.pow(p.diameterMm / 1000, 2) / 4);
    const extrapolated = q > Math.max(...Q) * 1.02 || q < Math.min(...Q) * 0.98;
    return { flowM3h: q, headM: h, velocity: V, hydraulicKW: p.rho * G * (q / 3600) * h / 1000, extrapolated, qMax: Math.min(qMax, Math.max(q * 1.6, Math.max(...Q) * 1.15)), pumpH, systemH: x => systemHead(x, p) };
  }

  /* ---------- GPA (US 4.0 scale) ---------- */
  const GRADE_POINTS = { "A+": 4.0, "A": 4.0, "A-": 3.7, "B+": 3.3, "B": 3.0, "B-": 2.7, "C+": 2.3, "C": 2.0, "C-": 1.7, "D+": 1.3, "D": 1.0, "D-": 0.7, "F": 0.0 };
  function gpa(courses, prior) {
    let pts = 0, cr = 0;
    for (const c of courses) {
      const credits = Number(c.credits);
      if (!(credits > 0) || !(c.grade in GRADE_POINTS)) continue;
      pts += GRADE_POINTS[c.grade] * credits; cr += credits;
    }
    const term = cr > 0 ? pts / cr : null;
    let cumulative = null;
    if (prior && prior.credits > 0 && prior.gpa >= 0) {
      const tc = prior.credits + cr;
      cumulative = tc > 0 ? (prior.gpa * prior.credits + pts) / tc : null;
    }
    return { termGpa: term, termCredits: cr, qualityPoints: pts, cumulative };
  }

  /* ---------- budget split ---------- */
  function budgetSplit(income, pNeeds, pWants, pSave) {
    const total = pNeeds + pWants + pSave;
    return { needs: income * pNeeds / 100, wants: income * pWants / 100, savings: income * pSave / 100, totalPct: total, yearlySavings: income * pSave / 100 * 12 };
  }

  /* ---------- debt payoff (monthly compounding) ---------- */
  function debtPayoff(balance, aprPct, payment) {
    const r = aprPct / 100 / 12;
    if (balance <= 0) return { months: 0, totalInterest: 0, totalPaid: 0 };
    if (payment <= balance * r) return { never: true, minPayment: balance * r };
    let bal = balance, months = 0, interest = 0, paid = 0;
    while (bal > 1e-9 && months < 1200) {
      const i = bal * r; interest += i; bal += i;
      const pay = Math.min(payment, bal); bal -= pay; paid += pay; months++;
    }
    return { months, totalInterest: interest, totalPaid: paid };
  }

  /* ---------- freelance rate ---------- */
  function freelanceRate({ takeHome, expenses, taxPct, hoursPerWeek, weeks }) {
    const t = taxPct / 100;
    if (t >= 1) return { error: "Tax rate must be below 100%." };
    const revenue = takeHome / (1 - t) + expenses;          // (R - expenses)(1 - t) = takeHome
    const hours = hoursPerWeek * weeks;
    if (!(hours > 0)) return { error: "Billable hours and weeks must be above zero." };
    const hourly = revenue / hours;
    return { revenue, hours, hourly, daily: hourly * hoursPerWeek / 5, monthly: revenue / 12, taxes: (revenue - expenses) * t };
  }

  /* ---------- savings goal (monthly deposits at month end, monthly compounding) ---------- */
  function monthsBetween(y1, m1, y2, m2) { return (y2 - y1) * 12 + (m2 - m1); }   // m = 1..12
  function savingsGoal({ goal, saved, months, ratePct }) {
    const n = Math.floor(months), r = (ratePct || 0) / 100 / 12;
    if (!(n >= 1)) return { error: "The target date must be at least one month away." };
    const growth = Math.pow(1 + r, n);
    const savedGrows = saved * growth;
    const remaining = goal - savedGrows;
    if (remaining <= 0) return { reached: true, monthly: 0, months: n, totalDeposits: 0, interest: savedGrows - saved };
    const monthly = r > 0 ? remaining * r / (growth - 1) : remaining / n;
    const totalDeposits = monthly * n;
    return { monthly, weekly: monthly * 12 / 52, months: n, totalDeposits, interest: goal - saved - totalDeposits };
  }
  /* months needed to reach goal saving `monthly` each month (null if never within 100 years) */
  function monthsToGoal(goal, saved, monthly, ratePct) {
    const r = (ratePct || 0) / 100 / 12;
    let bal = saved, n = 0;
    while (bal < goal - 1e-9 && n < 1200) { bal = bal * (1 + r) + monthly; n++; }
    return bal >= goal - 1e-9 ? n : null;
  }

  /* ---------- study / revision hours ---------- */
  function studyDays(daysLeft, restDaysPerWeek) {
    const per = 7 - restDaysPerWeek;
    return Math.floor(daysLeft / 7) * per + Math.min(daysLeft % 7, per);
  }
  function studyPlan({ topics, hoursPerTopic, reviewRounds, reviewPct, daysLeft, restDaysPerWeek }) {
    const first = topics * hoursPerTopic;
    const review = first * reviewRounds * reviewPct / 100;
    const total = first + review;
    if (!(daysLeft >= 1)) return { error: "The exam date must be in the future." };
    if (!(restDaysPerWeek >= 0 && restDaysPerWeek < 7)) return { error: "Rest days per week must be between 0 and 6." };
    const days = studyDays(Math.floor(daysLeft), Math.floor(restDaysPerWeek));
    if (days < 1) return { error: "No study days left before the exam with that many rest days." };
    const perDay = total / days;
    return { first, review, total, studyDays: days, perDay, perWeek: perDay * (7 - Math.floor(restDaysPerWeek)) };
  }

  root.GW = { G, swameeJain, colebrook, frictionFactor, regime, pipeFlow, lagrange3, systemHead, pumpOperatingPoint, GRADE_POINTS, gpa, budgetSplit, debtPayoff, freelanceRate,
              monthsBetween, savingsGoal, monthsToGoal, studyDays, studyPlan };
})(typeof window !== "undefined" ? window : globalThis);
