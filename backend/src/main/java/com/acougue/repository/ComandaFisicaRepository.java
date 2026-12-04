package com.acougue.repository;

import com.acougue.entity.ComandaFisica;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository
public interface ComandaFisicaRepository extends JpaRepository<ComandaFisica, Long> {

    List<ComandaFisica> findByLoteIdOrderByIdAsc(Long loteId);

    List<ComandaFisica> findAllByOrderByIdAsc();
}
