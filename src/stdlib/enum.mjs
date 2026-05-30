// stdlib/enum.mjs - Python enum shim (functional API)
//
// Provides Enum / IntEnum as callable factories plus an `auto` sentinel, backed
// by a runtime SOURCE IIFE that installs G.__ss_enum. The functional form needs
// no annotated class bodies, so it works end-to-end without codegen support:
//   Enum('Color', {'RED': 1, 'GREEN': 2})
//   Enum('Color', ['RED', 'GREEN'])          // auto-numbered from 1
//   Enum('Color', 'RED GREEN BLUE')          // space/comma split
// The returned enum object exposes members as properties (Color.RED), value
// lookup via call (Color(1)), name lookup via index (Color['RED']), a
// __members__ map, and iteration via __iter__ / values array.
//
// NOTE for integrator: the declarative `class Color(Enum):` form additionally
// needs class-base + class-field-annotation codegen support; this shim only
// guarantees the functional API.

export const SOURCE = `(function(G){
  if (G.__ss_enum) return;

  // auto() sentinel: returns a marker the constructor resolves to a sequential int.
  var AUTO = { __ss_auto__: true };
  function auto(){ return AUTO; }

  function makeMember(cls, name, value){
    var m = Object.create(null);
    m.name = name;
    m.value = value;
    m.__enum_class__ = cls;
    m.toString = function(){ return cls.__name__ + '.' + name; };
    // Python repr-ish; keep value rendering simple.
    m.__repr__ = function(){ return '<' + cls.__name__ + '.' + name + ': ' + JSON.stringify(value) + '>'; };
    return m;
  }

  // Normalize the second argument into an array of [name, rawValue|null] pairs.
  // rawValue null means "auto-number this entry".
  function normalizeNames(names){
    if (Array.isArray(names)){
      return names.map(function(n){ return [n, null]; });
    }
    if (typeof names === 'string'){
      var parts = names.split(/[\\s,]+/).filter(function(s){ return s.length; });
      return parts.map(function(n){ return [n, null]; });
    }
    if (names instanceof Map){
      var out = [];
      names.forEach(function(v, k){ out.push([k, v]); });
      return out;
    }
    if (names && typeof names === 'object'){
      return Object.keys(names).map(function(k){ return [k, names[k]]; });
    }
    throw new TypeError('Enum: unsupported names argument');
  }

  function buildEnum(typeName, isInt){
    return function(name, names){
      var pairs = normalizeNames(names);

      // The enum "class" is the returned callable: calling it does value lookup.
      var cls = function(value){
        if (cls.__value_map__.has(value)) return cls.__value_map__.get(value);
        throw new Error(value + ' is not a valid ' + name);
      };
      cls.__name__ = name;
      cls.__enum_type__ = typeName;
      cls.__members__ = Object.create(null);
      cls.__value_map__ = new Map();
      cls.__member_list__ = [];

      var autoCounter = 0;
      for (var i = 0; i < pairs.length; i++){
        var key = pairs[i][0];
        var raw = pairs[i][1];
        var value;
        if (raw === null || (raw && raw.__ss_auto__)){
          autoCounter += 1;
          value = autoCounter;
        } else {
          value = raw;
          // Keep the auto counter in step when values are explicit integers,
          // so a later auto() continues sensibly.
          if (typeof value === 'number' && Number.isInteger(value) && value > autoCounter){
            autoCounter = value;
          }
          if (isInt && typeof value !== 'number'){
            throw new TypeError('IntEnum value for ' + key + ' must be an int');
          }
        }
        var member = makeMember(cls, key, value);
        cls.__members__[key] = member;
        cls.__member_list__.push(member);
        // First member wins for a given value (Python aliases map to the first).
        if (!cls.__value_map__.has(value)) cls.__value_map__.set(value, member);
        // Expose as a property: Color.RED
        cls[key] = member;
      }

      // values array for iteration; __iter__ yields members.
      cls.values = cls.__member_list__.slice();
      cls.__iter__ = function(){
        var idx = 0, list = cls.__member_list__;
        return { next: function(){
          if (idx < list.length) return { value: list[idx++], done: false };
          return { value: undefined, done: true };
        } };
      };
      // Make the class itself iterable (for x in Color).
      cls[Symbol.iterator] = function(){ return cls.__iter__(); };

      return cls;
    };
  }

  var Enum = buildEnum('Enum', false);
  var IntEnum = buildEnum('IntEnum', true);

  var M = { Enum: Enum, IntEnum: IntEnum, auto: auto };
  G.__ss_enum = M;
})(typeof globalThis!=='undefined'?globalThis:this);`;

export const factory = (kernel) => (typeof globalThis !== 'undefined' ? globalThis : this).__ss_enum;

export const all = ['Enum', 'IntEnum', 'auto'];

export default { name: 'enum', SOURCE, factory, all };
