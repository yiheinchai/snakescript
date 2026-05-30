/**
 * [M-stdlib] datetime shim (minimal)
 *
 * date / datetime / timedelta over native Date with whole-day/second math.
 * Values are small wrapper objects; arithmetic returns the same wrappers.
 * (These are intentionally not plain JSON values — datetime objects in Python
 * are not JSON-serializable either; .isoformat()/str() give string output.)
 *
 * Public contract:
 *   export default { name, all, factory(kernel) -> namespaceObject, SOURCE }
 */

const DATETIME_NAMES = ['date', 'datetime', 'timedelta'];

/**
 * Live datetime namespace (Node-testable). Pure JS; kernel unused.
 * @param {object} _kernel runtime kernel (unused)
 * @returns {object} datetime namespace
 */
function factory(_kernel) {
  const pad = (n, w = 2) => String(n).padStart(w, '0');

  class timedelta {
    constructor(days = 0, seconds = 0, microseconds = 0, milliseconds = 0, minutes = 0, hours = 0, weeks = 0) {
      this._ms = ((((weeks * 7 + days) * 24 + hours) * 60 + minutes) * 60 + seconds) * 1000 + milliseconds + Math.floor(microseconds / 1000);
    }
    get days() { return Math.floor(this._ms / 86400000); }
    get seconds() { return Math.floor((this._ms % 86400000) / 1000); }
    total_seconds() { return this._ms / 1000; }
    __add__(o) { const t = new timedelta(); t._ms = this._ms + o._ms; return t; }
    toString() {
      const d = this.days; const s = this.seconds;
      const h = Math.floor(s / 3600); const mi = Math.floor((s % 3600) / 60); const se = s % 60;
      const time = `${h}:${pad(mi)}:${pad(se)}`;
      return d ? `${d} day${Math.abs(d) === 1 ? '' : 's'}, ${time}` : time;
    }
  }

  class date {
    constructor(year, month, day) { this._d = new Date(year, (month || 1) - 1, day || 1); }
    static today() { const n = new Date(); return new date(n.getFullYear(), n.getMonth() + 1, n.getDate()); }
    static fromisoformat(s) { const [y, m, d] = s.split('-').map(Number); return new date(y, m, d); }
    get year() { return this._d.getFullYear(); }
    get month() { return this._d.getMonth() + 1; }
    get day() { return this._d.getDate(); }
    weekday() { return (this._d.getDay() + 6) % 7; } // Mon=0
    isoformat() { return `${this.year}-${pad(this.month)}-${pad(this.day)}`; }
    toString() { return this.isoformat(); }
    __add__(td) { const r = new date(this.year, this.month, this.day); r._d = new Date(this._d.getTime() + td._ms); return r; }
    __sub__(o) { if (o instanceof timedelta) { const r = new date(this.year, this.month, this.day); r._d = new Date(this._d.getTime() - o._ms); return r; } const t = new timedelta(); t._ms = this._d.getTime() - o._d.getTime(); return t; }
  }

  class datetime extends date {
    constructor(year, month, day, hour = 0, minute = 0, second = 0, microsecond = 0) {
      super(year, month, day);
      this._d = new Date(year, (month || 1) - 1, day || 1, hour, minute, second, Math.floor(microsecond / 1000));
    }
    static now() { const n = new Date(); return new datetime(n.getFullYear(), n.getMonth() + 1, n.getDate(), n.getHours(), n.getMinutes(), n.getSeconds()); }
    static utcnow() { return datetime.now(); }
    static fromtimestamp(ts) { const n = new Date(ts * 1000); return new datetime(n.getFullYear(), n.getMonth() + 1, n.getDate(), n.getHours(), n.getMinutes(), n.getSeconds()); }
    static fromisoformat(s) { const d = new Date(s); return new datetime(d.getFullYear(), d.getMonth() + 1, d.getDate(), d.getHours(), d.getMinutes(), d.getSeconds()); }
    get hour() { return this._d.getHours(); }
    get minute() { return this._d.getMinutes(); }
    get second() { return this._d.getSeconds(); }
    timestamp() { return this._d.getTime() / 1000; }
    isoformat() { return `${this.year}-${pad(this.month)}-${pad(this.day)}T${pad(this.hour)}:${pad(this.minute)}:${pad(this.second)}`; }
    toString() { return this.isoformat().replace('T', ' '); }
  }
  // expose timedelta on date/datetime for `from datetime import date` patterns
  return { date, datetime, timedelta };
}

const SOURCE = `
(function(){
  var pad = function(n,w){ if(w===undefined)w=2; return String(n).padStart(w,'0'); };
  function timedelta(days,seconds,microseconds,milliseconds,minutes,hours,weeks){
    days=days||0; seconds=seconds||0; microseconds=microseconds||0; milliseconds=milliseconds||0; minutes=minutes||0; hours=hours||0; weeks=weeks||0;
    this._ms = ((((weeks*7+days)*24+hours)*60+minutes)*60+seconds)*1000 + milliseconds + Math.floor(microseconds/1000);
  }
  timedelta.prototype.total_seconds = function(){ return this._ms/1000; };
  Object.defineProperty(timedelta.prototype,'days',{get:function(){return Math.floor(this._ms/86400000);}});
  Object.defineProperty(timedelta.prototype,'seconds',{get:function(){return Math.floor((this._ms%86400000)/1000);}});
  timedelta.prototype.__add__ = function(o){ var t=new timedelta(); t._ms=this._ms+o._ms; return t; };
  timedelta.prototype.toString = function(){ var d=this.days; var s=this.seconds; var h=Math.floor(s/3600); var mi=Math.floor((s%3600)/60); var se=s%60; var time=h+':'+pad(mi)+':'+pad(se); return d?(d+' day'+(Math.abs(d)===1?'':'s')+', '+time):time; };

  function date(year,month,day){ this._d=new Date(year,(month||1)-1,day||1); }
  date.today = function(){ var n=new Date(); return new date(n.getFullYear(),n.getMonth()+1,n.getDate()); };
  date.fromisoformat = function(s){ var p=s.split('-').map(Number); return new date(p[0],p[1],p[2]); };
  Object.defineProperty(date.prototype,'year',{get:function(){return this._d.getFullYear();}});
  Object.defineProperty(date.prototype,'month',{get:function(){return this._d.getMonth()+1;}});
  Object.defineProperty(date.prototype,'day',{get:function(){return this._d.getDate();}});
  date.prototype.weekday = function(){ return (this._d.getDay()+6)%7; };
  date.prototype.isoformat = function(){ return this.year+'-'+pad(this.month)+'-'+pad(this.day); };
  date.prototype.toString = function(){ return this.isoformat(); };
  date.prototype.__add__ = function(td){ var r=new date(this.year,this.month,this.day); r._d=new Date(this._d.getTime()+td._ms); return r; };
  date.prototype.__sub__ = function(o){ if(o instanceof timedelta){ var r=new date(this.year,this.month,this.day); r._d=new Date(this._d.getTime()-o._ms); return r; } var t=new timedelta(); t._ms=this._d.getTime()-o._d.getTime(); return t; };

  function datetime(year,month,day,hour,minute,second,microsecond){
    date.call(this,year,month,day);
    this._d=new Date(year,(month||1)-1,day||1,hour||0,minute||0,second||0,Math.floor((microsecond||0)/1000));
  }
  datetime.prototype = Object.create(date.prototype);
  datetime.prototype.constructor = datetime;
  datetime.now = function(){ var n=new Date(); return new datetime(n.getFullYear(),n.getMonth()+1,n.getDate(),n.getHours(),n.getMinutes(),n.getSeconds()); };
  datetime.utcnow = function(){ return datetime.now(); };
  datetime.fromtimestamp = function(ts){ var n=new Date(ts*1000); return new datetime(n.getFullYear(),n.getMonth()+1,n.getDate(),n.getHours(),n.getMinutes(),n.getSeconds()); };
  datetime.fromisoformat = function(s){ var d=new Date(s); return new datetime(d.getFullYear(),d.getMonth()+1,d.getDate(),d.getHours(),d.getMinutes(),d.getSeconds()); };
  Object.defineProperty(datetime.prototype,'hour',{get:function(){return this._d.getHours();}});
  Object.defineProperty(datetime.prototype,'minute',{get:function(){return this._d.getMinutes();}});
  Object.defineProperty(datetime.prototype,'second',{get:function(){return this._d.getSeconds();}});
  datetime.prototype.timestamp = function(){ return this._d.getTime()/1000; };
  datetime.prototype.isoformat = function(){ return this.year+'-'+pad(this.month)+'-'+pad(this.day)+'T'+pad(this.hour)+':'+pad(this.minute)+':'+pad(this.second); };
  datetime.prototype.toString = function(){ return this.isoformat().replace('T',' '); };

  G.__ss_datetime = { date: date, datetime: datetime, timedelta: timedelta };
})();
`;

export default {
  name: 'datetime',
  all: DATETIME_NAMES,
  factory,
  SOURCE,
};
