require "rails_helper"
require_relative "summary_world"

RSpec.describe Appointments::Summary::Figures do
  include_context "con un negocio de prueba"

  def figures(range: local(2026, 11, 1).utc...local(2026, 12, 1).utc, branch_ids: [ branch.id ])
    described_class.call(branch_ids:, company:, range:)
  end

  it "con 45 completadas y 5 ausencias en una semana, las ausencias son 10 %" do
    45.times { book }
    5.times { book(status: "no_show") }

    result = figures(range: local(2026, 11, 2).utc...local(2026, 11, 9).utc)

    expect([ result.attended, result.no_shows, result.no_show_rate ]).to eq([ 45, 5, 10.0 ])
  end

  it "con 30 reservas públicas y 70 del panel, el 30 % es en línea" do
    30.times { book(source: "public_booking") }
    70.times { book }

    result = figures

    expect([ result.bookings, result.online_bookings, result.online_rate ]).to eq([ 100, 30, 30 ])
  end

  it "con una visita sin cerrar (checked_in) no la cuenta como atendida ni como ingreso, pero sí como reserva" do
    haircut = service("Corte")
    book(status: "checked_in", services: [ haircut ])

    result = figures

    expect([ result.attended, result.revenue.amount_minor, result.bookings, result.no_show_rate ]).to eq([ 0, 0, 1, nil ])
  end

  it "no cuenta las canceladas ni las reprogramadas en ninguna cifra" do
    haircut = service("Corte")
    book(status: "cancelled", services: [ haircut ], source: "public_booking")
    book(status: "rescheduled", services: [ haircut ], source: "public_booking")

    result = figures

    expect(result.to_h.values_at(:attended, :no_shows, :bookings, :online_bookings)).to eq([ 0, 0, 0, 0 ])
    expect(result.revenue.amount_minor).to eq(0)
  end

  it "suma los precios de todos los servicios de una cita, que sigue siendo una" do
    book(services: [ service("Corte", price_minor: 15_000), service("Barba", price_minor: 5_050) ])

    result = figures

    expect([ result.attended, result.revenue.amount_minor, result.revenue.currency ]).to eq([ 1, 20_050, "NIO" ])
  end

  it "conserva el precio copiado en la cita aunque el servicio cambie después" do
    haircut = service("Corte", price_minor: 15_000)
    book(services: [ haircut ])
    haircut.update!(price_minor: 99_000)

    expect(figures.revenue.amount_minor).to eq(15_000)
  end

  it "sin citas los porcentajes son nulos y los ingresos cero" do
    result = figures

    expect([ result.attended, result.no_show_rate, result.online_rate, result.revenue.amount_minor ]).to eq([ 0, nil, nil, 0 ])
  end

  it "con citas de otra sucursal, empresa u organización, no las incluye" do
    other_branch = create(:branch, company:)
    create(:professional_branch_assignment, professional:, branch: other_branch)
    book(where: other_branch)
    other_company = create(:company)
    book(who: create(:professional, company: other_company), where: create(:branch, company: other_company),
         customer: create(:customer, company: other_company))
    foreign = create(:organization)
    with_tenant(foreign) do
      foreign_company = create(:company)
      create(:appointment, professional: create(:professional, company: foreign_company), starts_at: local(2026, 11, 5, 9), status: "completed")
    end

    expect(figures.attended).to eq(0)
  end

  it "deja fuera lo que empieza después del corte" do
    book(at: local(2026, 11, 10, 9))
    book(at: local(2026, 11, 20, 9), status: "scheduled")

    expect(figures(range: local(2026, 11, 1).utc...local(2026, 11, 15).utc).bookings).to eq(1)
  end

  describe "origen de una cita movida" do
    def move(appointment, source:, at:)
      appointment.update!(status: "rescheduled")
      book(at:, source:, rescheduled_from_id: appointment.id, status: "scheduled")
    end

    it "una reserva en línea movida por el equipo sigue siendo en línea" do
      move(book(at: local(2026, 11, 3, 9), source: "public_booking", status: "scheduled"), source: "panel", at: local(2026, 11, 4, 9))

      expect([ figures.bookings, figures.online_bookings ]).to eq([ 1, 1 ])
    end

    it "una cita del panel movida por el cliente sigue siendo del panel" do
      move(book(at: local(2026, 11, 3, 9), status: "scheduled"), source: "public_booking", at: local(2026, 11, 4, 9))

      expect([ figures.bookings, figures.online_bookings ]).to eq([ 1, 0 ])
    end

    it "con dos movimientos manda la primera reserva" do
      first = book(at: local(2026, 11, 3, 9), source: "public_booking", status: "scheduled")
      second = move(first, source: "panel", at: local(2026, 11, 4, 9))
      move(second, source: "panel", at: local(2026, 11, 5, 9))

      expect([ figures.bookings, figures.online_bookings ]).to eq([ 1, 1 ])
    end
  end
end
