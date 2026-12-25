module Backoffice
  module BusinessMetrics
    module Percent
      # A whole percentage; nil when there is nothing to divide by: "no data" is not 0 %.
      def self.of(part, whole)
        (part * 100.0 / whole).round unless whole.zero?
      end
    end
  end
end
