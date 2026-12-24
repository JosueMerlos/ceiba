module Access
  # What each API key scope grants. Modules declare theirs: access cannot depend on them.
  class ApiScopes
    def initialize = @by_module = {}

    # A module only hands out its own permissions, never the platform's (users, customers, support).
    def register(module_key, scopes)
      foreign = scopes.values.flatten.reject { it.start_with?("#{module_key}.") }
      raise ArgumentError, "#{module_key} no puede dar estos permisos a una clave: #{foreign.join(', ')}" if foreign.any?
      raise ArgumentError, "La plataforma no tiene scopes para claves de API" if module_key == "platform"

      @by_module[module_key] = scopes.transform_values { it.dup.freeze }.freeze
    end

    def all = @by_module.values.reduce({}, :merge)

    def permissions_for(scopes) = all.values_at(*scopes).compact.flatten.uniq
  end
end
