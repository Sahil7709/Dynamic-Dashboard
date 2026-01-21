function maybeConvertToNumber(value) {
  if (typeof value === 'string' && value.trim() !== '') {
    if (!isNaN(value)) {
      const num = Number(value);
      if (!isNaN(num)) {
        return num;
      }
    }
    if (looksLikeDateString(value)) {
      // Convert date string to Date object for MongoDB comparison
      try {
        return new Date(value);
      } catch (e) {
        // If conversion fails, return as string
        return value;
      }
    }
  }
  return value;
}

function handleDateRange(from, to) {
  try {
    let fromDate, toDate;
    if (/^\d{4}-\d{2}-\d{2}$/.test(from)) {
      fromDate = new Date(from + 'T00:00:00.000Z');
    } else {
      fromDate = new Date(from);
    }
    
    if (/^\d{4}-\d{2}-\d{2}$/.test(to)) {
      toDate = new Date(to + 'T00:00:00.000Z');
    } else {
      toDate = new Date(to);
    }
    
    if (isNaN(fromDate.getTime()) || isNaN(toDate.getTime())) {
      return { from: maybeConvertToNumber(from), to: maybeConvertToNumber(to) };
    }
    
    const endOfDay = new Date(toDate);
    endOfDay.setUTCHours(23, 59, 59, 999);
    
    return {
      from: fromDate.toISOString(),
      to: endOfDay.toISOString()
    };
  } catch (e) {
    return { from: maybeConvertToNumber(from), to: maybeConvertToNumber(to) };
  }
}

function looksLikeDateString(str) {
  const datePatterns = [
    /^\d{4}-\d{2}-\d{2}$/,           // YYYY-MM-DD
    /^\d{4}-\d{2}-\d{2}T/,          // ISO date with time
    /^\d{1,2}\/\d{1,2}\/\d{4}$/,    // MM/DD/YYYY or DD/MM/YYYY
    /^\d{4}\/\d{2}\/\d{2}$/         // YYYY/MM/DD
  ];
  
  return datePatterns.some(pattern => pattern.test(str));
}

const OPERATORS = {
  eq: v => {
    // Auto-detect dates and convert to range for better matching
    if (looksLikeDateString(v) && !v.includes('T')) {
      // Date only (YYYY-MM-DD) - convert to full day range
      const startDate = new Date(v + 'T00:00:00.000Z');
      const endDate = new Date(v + 'T23:59:59.999Z');
      return { $gte: startDate, $lte: endDate };
    }
    return { $eq: maybeConvertToNumber(v) };
  },
  ne: v => ({ $ne: maybeConvertToNumber(v) }),
  gt: v => ({ $gt: maybeConvertToNumber(v) }),
  gte: v => ({ $gte: maybeConvertToNumber(v) }),
  lt: v => ({ $lt: maybeConvertToNumber(v) }),
  lte: v => ({ $lte: maybeConvertToNumber(v) }),

  startsWith: v => ({ $regex: `^${v}`, $options: "i" }),
  endsWith: v => ({ $regex: `${v}$`, $options: "i" }),
  contains: v => ({ $regex: v, $options: "i" }),
  notContains: v => ({ $not: { $regex: v, $options: "i" } }),

  in: v => ({ $in: Array.isArray(v) ? v : [v] }),
  notIn: v => ({ $nin: Array.isArray(v) ? v : [v] }),

  exists: () => ({ $exists: true }),
  notExists: () => ({ $exists: false }),

  isNull: () => ({ $eq: null }),
  isNotNull: () => ({ $ne: null }),

  between: v => {
    if (looksLikeDateString(v.from) && looksLikeDateString(v.to)) {
      const fromISO = v.from.includes('T') ? v.from : v.from + 'T00:00:00.000Z';
      const toISO = v.to.includes('T') ? v.to : v.to + 'T23:59:59.999Z';
      // Convert to Date objects for MongoDB comparison
      return { $gte: new Date(fromISO), $lte: new Date(toISO) };
    }
    return { $gte: maybeConvertToNumber(v.from), $lte: maybeConvertToNumber(v.to) };
  },
  
  // Enhanced date range operators
  dateEquals: v => {
    // Handle date equality with flexible formats
    if (looksLikeDateString(v)) {
      if (v.includes('T')) {
        // Exact timestamp
        return { $eq: new Date(v) };
      } else {
        // Date only - match any time on that date
        const startDate = new Date(v + 'T00:00:00.000Z');
        const endDate = new Date(v + 'T23:59:59.999Z');
        return { $gte: startDate, $lte: endDate };
      }
    }
    return { $eq: maybeConvertToNumber(v) };
  },
  
  dateRange: v => {
    // Smart date range handling
    if (v.from && v.to) {
      const fromDate = looksLikeDateString(v.from) ? 
        (v.from.includes('T') ? new Date(v.from) : new Date(v.from + 'T00:00:00.000Z')) :
        maybeConvertToNumber(v.from);
        
      const toDate = looksLikeDateString(v.to) ?
        (v.to.includes('T') ? new Date(v.to) : new Date(v.to + 'T23:59:59.999Z')) :
        maybeConvertToNumber(v.to);
        
      return { $gte: fromDate, $lte: toDate };
    }
    return {};
  },
  before: v => ({ $lt: maybeConvertToNumber(v) }),
  after: v => ({ $gt: maybeConvertToNumber(v) }),

  lastNDays: n => ({
    $gte: new Date(Date.now() - n * 24 * 60 * 60 * 1000)
  }),

  lastNMonths: n => ({
    $gte: new Date(new Date().setMonth(new Date().getMonth() - n))
  })
};

export default OPERATORS;