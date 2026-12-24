require "rails_helper"

# Every change made in Flipper UI leaves a platform audit event with its author.
RSpec.describe "Auditoría de los cambios en Flipper UI" do
  before { travel_to(Time.utc(2026, 1, 15, 12, 0, 10)) }

  let(:staff) { create(:platform_staff, :enrolled) }

  def events
    ApplicationRecord.connection.select_all(
      "SELECT staff_id, metadata, ip, user_agent, request_id FROM platform_audit_events WHERE action = 'flipper.changed' ORDER BY created_at, id"
    ).map { |row| row.merge("metadata" => JSON.parse(row["metadata"])) }
  end

  def token
    host!(StaffAuthenticationHelpers::HOST)
    get "/flipper/features/new"
    response.body[/name="authenticity_token" value="([^"]+)"/, 1]
  end

  def flipper_post(path, params = {})
    csrf = token
    post "/flipper#{path}", params: params.merge(authenticity_token: csrf), headers: { "User-Agent" => "Navegador de prueba" }
  end

  def changes = events.map { |event| event["metadata"].values_at("flag", "operation", "gate", "value") }

  context "con un operador con sesión completa" do
    before { sign_in_staff(staff) }

    it "crear, activar, desactivar y borrar un flag dejan cada uno su evento" do
      flipper_post "/features", value: "nuevo_flag"
      flipper_post "/features/nuevo_flag/boolean", action: "Enable"
      flipper_post "/features/nuevo_flag/boolean", action: "Disable"
      flipper_post "/features/nuevo_flag", _method: "delete"

      expect(changes).to eq([
        [ "nuevo_flag", "add", nil, nil ],
        [ "nuevo_flag", "enable", "boolean", "true" ],
        [ "nuevo_flag", "disable", "boolean", "false" ],
        [ "nuevo_flag", "remove", nil, nil ]
      ])
    end

    it "el evento lleva al operador y los datos de la petición" do
      flipper_post "/features", value: "nuevo_flag"

      expect(events.sole).to include("staff_id" => staff.id, "request_id" => be_present, "user_agent" => "Navegador de prueba")
      expect(events.sole["ip"].to_s).to eq("127.0.0.1")
    end

    it "activar para un actor y por porcentaje registran la compuerta y el valor" do
      flipper_post "/features", value: "nuevo_flag"
      flipper_post "/features/nuevo_flag/actors", value: "Organization;abc", operation: "enable"
      flipper_post "/features/nuevo_flag/percentage_of_time", value: "25"

      expect(changes.drop(1)).to eq([
        [ "nuevo_flag", "enable", "actors", "Organization;abc" ],
        [ "nuevo_flag", "enable", "percentage_of_time", "25" ]
      ])
    end

    it "volver a crear un flag que ya existe o a activarlo no deja otro evento" do
      flipper_post "/features", value: "nuevo_flag"
      flipper_post "/features/nuevo_flag/boolean", action: "Enable"

      expect do
        flipper_post "/features", value: "nuevo_flag"
        flipper_post "/features/nuevo_flag/boolean", action: "Enable"
      end.not_to change { events.size }
    end

    it "importar un archivo deja un evento por cada cambio" do
      export = { version: 1, features: { "importado" => { boolean: "true", expression: nil, groups: [], actors: [], percentage_of_actors: nil, percentage_of_time: nil } } }
      file = Rack::Test::UploadedFile.new(StringIO.new(export.to_json), "application/json", original_filename: "flags.json")

      flipper_post "/settings/import", file: file

      expect(Flipper.enabled?(:importado)).to be(true)
      expect(changes).to include([ "importado", "add", nil, nil ], [ "importado", "enable", "boolean", "true" ])
    end

    it "si la auditoría falla, el flag no cambia" do
      flipper_post "/features", value: "nuevo_flag"
      allow(Audit).to receive(:record_platform).and_raise(ActiveRecord::StatementInvalid, "audit down")

      expect { flipper_post "/features/nuevo_flag/boolean", action: "Enable" }.to raise_error(ActiveRecord::StatementInvalid)

      expect(Flipper.enabled?(:nuevo_flag)).to be(false)
    end

    it "cada operador queda como autor de lo suyo" do
      flipper_post "/features", value: "del_primero"
      other = create(:platform_staff, :enrolled)
      reset!
      sign_in_staff(other)
      flipper_post "/features", value: "del_segundo"

      expect(events.map { |event| [ event.dig("metadata", "flag"), event["staff_id"] ] })
        .to eq([ [ "del_primero", staff.id ], [ "del_segundo", other.id ] ])
    end
  end
end
